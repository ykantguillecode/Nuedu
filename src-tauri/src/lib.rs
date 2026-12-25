//! Comandos Tauri: capa fina sobre `nuedu-core` y `nuedu-pdf`.
use std::{
    collections::HashSet,
    fs,
    path::{Path, PathBuf},
    sync::Mutex,
    time::Duration,
};

use notify::{RecommendedWatcher, RecursiveMode, Watcher as _};
use nuedu_core::{
    config::{self, VaultConfig},
    frontmatter,
    index::{self, Index, Node, SearchResult},
    subjects::{self, Subject},
    vault::{self, Vault},
};
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};

#[derive(Default)]
struct AppState {
    vault: Mutex<Option<Vault>>,
    index: Mutex<Index>,
    /// Serializa las lecturas-modificaciones de subjects.json.
    subjects: Mutex<()>,
    watcher: Mutex<Option<RecommendedWatcher>>,
}

impl AppState {
    fn vault(&self) -> Result<Vault, String> {
        self.vault.lock().unwrap().clone().ok_or_else(|| "No hay vault abierto".into())
    }
}

type St<'a> = State<'a, AppState>;

fn text(p: PathBuf) -> String {
    p.to_string_lossy().into()
}

#[tauri::command(async)]
fn set_vault(app: AppHandle, path: String, s: St) -> Result<String, String> {
    let v = Vault::open(&path)?;
    app.asset_protocol_scope().allow_directory(&v.root, true).map_err(|e| e.to_string())?;
    let root = text(v.root.clone());
    *s.index.lock().unwrap() = Index::default();
    *s.vault.lock().unwrap() = Some(v);
    Ok(root)
}

#[tauri::command(async)]
fn vault_tree(s: St) -> Result<Vec<Node>, String> {
    let v = s.vault()?;
    s.index.lock().unwrap().tree(&v)
}

#[tauri::command(async)]
fn search_vault(query: String, s: St) -> Result<Vec<SearchResult>, String> {
    index::search(&s.vault()?, &query)
}

#[tauri::command(async)]
fn read_note(path: String, s: St) -> Result<String, String> {
    s.vault()?.read_note(&path)
}

#[tauri::command(async)]
fn write_note(path: String, content: String, s: St) -> Result<(), String> {
    s.vault()?.write_note(&path, &content)
}

#[tauri::command(async)]
fn create_dir(parent: String, name: String, s: St) -> Result<String, String> {
    s.vault()?.create_dir(&parent, &name).map(text)
}

#[tauri::command(async)]
fn create_note(dir: String, name: String, s: St) -> Result<String, String> {
    s.vault()?.create_note(&dir, &name).map(text)
}

#[tauri::command(async)]
fn rename_entry(path: String, new_name: String, s: St) -> Result<String, String> {
    let v = s.vault()?;
    let _guard = s.subjects.lock().unwrap();
    v.rename_entry(&path, &new_name).map(text)
}

#[tauri::command(async)]
fn move_entry(path: String, dest_dir: String, s: St) -> Result<String, String> {
    let v = s.vault()?;
    let _guard = s.subjects.lock().unwrap();
    v.move_entry(&path, &dest_dir).map(text)
}

#[tauri::command(async)]
fn delete_entry(path: String, s: St) -> Result<(), String> {
    s.vault()?.delete_entry(&path)
}

#[tauri::command(async)]
fn meta_read(dir: String, name: String, s: St) -> Result<Option<String>, String> {
    s.vault()?.meta_read(&dir, &name)
}

#[tauri::command(async)]
fn meta_write(dir: String, name: String, content: String, s: St) -> Result<(), String> {
    s.vault()?.meta_write(&dir, &name, &content)
}

#[tauri::command(async)]
fn subjects_get(s: St) -> Result<Vec<Subject>, String> {
    subjects::load(&s.vault()?)
}

#[tauri::command(async)]
fn subjects_set(subjects: Vec<Subject>, s: St) -> Result<(), String> {
    let v = s.vault()?;
    let _guard = s.subjects.lock().unwrap();
    subjects::save(&v, subjects)
}

#[tauri::command(async)]
fn config_get(s: St) -> Result<Option<VaultConfig>, String> {
    config::get(&s.vault()?)
}

#[tauri::command(async)]
fn config_set(config: VaultConfig, s: St) -> Result<(), String> {
    config::set(&s.vault()?, &config)
}

#[tauri::command(async)]
fn save_attachment(request: tauri::ipc::Request<'_>, s: St) -> Result<String, String> {
    let header = |name: &str| {
        let value = request.headers().get(name).and_then(|v| v.to_str().ok());
        vault::percent_decode(value.ok_or_else(|| format!("Falta la cabecera {name}"))?)
    };
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("Se esperaban bytes".into());
    };
    s.vault()?.save_attachment(&header("x-note")?, &header("x-name")?, bytes)
}

#[tauri::command(async)]
fn import_image(src_path: String, note_path: String, s: St) -> Result<String, String> {
    s.vault()?.import_image(&src_path, &note_path)
}

#[tauri::command(async)]
fn write_text_export(dest: String, content: String) -> Result<(), String> {
    vault::write_text_export(Path::new(&dest), &content)
}

// shortcut: solo hasta que el frontend exporte HTML en TS; entonces se borra junto a pulldown-cmark.
#[tauri::command(async)]
fn export_note(path: String, dest: String, format: String, s: St) -> Result<(), String> {
    let src = s.vault()?.resolve(&path)?;
    let md = fs::read_to_string(&src).map_err(|e| e.to_string())?;
    let out = match format.as_str() {
        "md" => md,
        "html" => {
            use pulldown_cmark::{Options, Parser, html};
            let opts = Options::ENABLE_TABLES
                | Options::ENABLE_STRIKETHROUGH
                | Options::ENABLE_TASKLISTS
                | Options::ENABLE_FOOTNOTES;
            let mut body = String::new();
            html::push_html(&mut body, Parser::new_ext(frontmatter::split(&md).1, opts));
            let title = src
                .file_stem()
                .unwrap_or_default()
                .to_string_lossy()
                .replace('&', "&amp;")
                .replace('<', "&lt;")
                .replace('>', "&gt;");
            format!(
                "<!doctype html><html lang=\"es\"><head><meta charset=\"utf-8\"><title>{title}</title>\
                 <style>body{{font-family:Inter,system-ui,sans-serif;max-width:780px;margin:2rem auto;padding:0 1rem;line-height:1.7;color:#222}}\
                 code{{background:#f2f2f2;padding:.1em .3em;border-radius:4px}}table{{border-collapse:collapse}}td,th{{border:1px solid #ccc;padding:.3em .6em}}</style>\
                 </head><body>{body}</body></html>"
            )
        }
        _ => return Err("Formato no soportado".into()),
    };
    vault::write_text_export(Path::new(&dest), &out)
}

#[tauri::command(async)]
fn import_md(src_path: String, dir: String, s: St) -> Result<String, String> {
    s.vault()?.import_md(&src_path, &dir).map(text)
}

#[derive(Serialize)]
struct ImportResult {
    file: String,
    note: Option<String>,
    error: Option<String>,
}

fn pdf_lib_dir(app: &AppHandle) -> Result<PathBuf, String> {
    if cfg!(debug_assertions) {
        Ok(PathBuf::from(concat!(env!("CARGO_MANIFEST_DIR"), "/libs")))
    } else {
        app.path()
            .resolve("libs", tauri::path::BaseDirectory::Resource)
            .map_err(|e| e.to_string())
    }
}

fn import_one(v: &Vault, pdf: &Path, dir: &str, lib_dir: &Path) -> Result<String, String> {
    if !vault::has_ext(pdf, "pdf") {
        return Err("El archivo no es un PDF".into());
    }
    let stem = pdf.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_else(|| "PDF".into());
    let bytes = fs::read(pdf).map_err(|e| e.to_string())?;
    let body = nuedu_pdf::pdf_a_markdown(bytes, lib_dir)?;
    v.add_note(dir, &stem, |title| format!("# {title}\n\n{body}\n")).map(text)
}

#[tauri::command(async)]
fn import_pdfs(app: AppHandle, pdf_paths: Vec<String>, dir: String, s: St) -> Result<Vec<ImportResult>, String> {
    let v = s.vault()?;
    v.resolve(&dir)?;
    let lib_dir = pdf_lib_dir(&app)?;
    let total = pdf_paths.len();
    let progress = |done: usize, file: Option<&str>| {
        let _ = app.emit("import-progress", serde_json::json!({ "done": done, "total": total, "file": file }));
    };
    let results = pdf_paths
        .into_iter()
        .enumerate()
        .map(|(i, p)| {
            let file = Path::new(&p)
                .file_name()
                .map(|s| s.to_string_lossy().into_owned())
                .unwrap_or_else(|| p.clone());
            progress(i, Some(&file));
            match import_one(&v, Path::new(&p), &dir, &lib_dir) {
                Ok(note) => ImportResult { file, note: Some(note), error: None },
                Err(e) => ImportResult { file, note: None, error: Some(e) },
            }
        })
        .collect();
    progress(total, None);
    Ok(results)
}

fn session_file(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let current = dir.join("session.json");
    if !current.exists()
        && let Some(parent) = dir.parent() {
            for legacy_name in ["com.guille.orbitrs", "com.guille.rsmd"] {
                let legacy = parent.join(legacy_name).join("session.json");
                if legacy.is_file() {
                    let _ = fs::copy(legacy, &current);
                    break;
                }
            }
        }
    Ok(current)
}

#[tauri::command(async)]
fn last_vault_get(app: AppHandle) -> Result<Option<String>, String> {
    let f = session_file(&app)?;
    if !f.exists() {
        return Ok(None);
    }
    let txt = fs::read_to_string(f).map_err(|e| e.to_string())?;
    let v: serde_json::Value = serde_json::from_str(&txt).map_err(|e| e.to_string())?;
    Ok(v.get("last_vault").and_then(|x| x.as_str()).map(String::from))
}

#[tauri::command(async)]
fn last_vault_set(app: AppHandle, path: String) -> Result<(), String> {
    let json = serde_json::json!({ "last_vault": path }).to_string();
    vault::write_atomic(&session_file(&app)?, json.as_bytes()).map_err(|e| e.to_string())
}

fn collect(ev: notify::Result<notify::Event>, root: &Path, out: &mut HashSet<String>) {
    let Ok(ev) = ev else { return };
    if matches!(ev.kind, notify::EventKind::Access(_)) {
        return;
    }
    for p in ev.paths {
        let Ok(rel) = p.strip_prefix(root) else { continue };
        if rel.components().any(|c| c.as_os_str().to_string_lossy().starts_with('.')) {
            continue;
        }
        out.insert(p.to_string_lossy().into());
    }
}

#[tauri::command(async)]
fn watch_vault(app: AppHandle, s: St) -> Result<(), String> {
    let root = s.vault()?.root;
    let (tx, rx) = std::sync::mpsc::channel::<notify::Result<notify::Event>>();
    let mut watcher = notify::recommended_watcher(tx).map_err(|e| e.to_string())?;
    watcher.watch(&root, RecursiveMode::Recursive).map_err(|e| e.to_string())?;
    *s.watcher.lock().unwrap() = Some(watcher);

    // El hilo termina al sustituirse el watcher (se cierra el canal).
    std::thread::spawn(move || {
        while let Ok(first) = rx.recv() {
            let mut paths = HashSet::new();
            collect(first, &root, &mut paths);
            while let Ok(ev) = rx.recv_timeout(Duration::from_millis(250)) {
                collect(ev, &root, &mut paths);
            }
            if !paths.is_empty() {
                let _ = app.emit("vault-changed", paths.into_iter().collect::<Vec<String>>());
            }
        }
    });
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .manage(AppState::default())
        .invoke_handler(tauri::generate_handler![
            set_vault, vault_tree, search_vault, read_note, write_note, create_dir, create_note, export_note,
            meta_read, meta_write, last_vault_get, last_vault_set, watch_vault, rename_entry, delete_entry,
            move_entry, import_md, import_pdfs, subjects_get, subjects_set, config_get, config_set,
            save_attachment, import_image, write_text_export
        ])
        .run(tauri::generate_context!())
        .expect("error al arrancar la aplicación");
}
