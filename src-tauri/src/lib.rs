//! Comandos Tauri: capa fina sobre `nuedu-core` y `nuedu-pdf`.
#[cfg(target_os = "linux")]
mod busqueda_dbus;
mod cmd;
mod entrada;
mod integracion;
mod media;
mod plugins;
#[cfg(target_os = "linux")]
mod presion;
mod state;

use std::{
    collections::HashSet,
    fs,
    path::{Path, PathBuf},
    time::{Duration, Instant},
};

use notify::{RecursiveMode, Watcher as _};
use nuedu_core::{
    config::{self, VaultConfig},
    index::{self, Index, Node, SearchResult},
    subjects::{self, Subject},
    vault::{self, Guardado, Vault},
};
use serde::Serialize;
use state::{AppState, St};
use tauri::{AppHandle, Emitter, Manager};

fn text(p: PathBuf) -> String {
    vault::ui_path(&p)
}

#[tauri::command(async)]
fn set_vault(app: AppHandle, path: String, s: St) -> Result<String, String> {
    let v = Vault::open(&path)?;
    app.asset_protocol_scope().allow_directory(&v.root, true).map_err(|e| e.to_string())?;
    let root = text(v.root.clone());
    *s.index.lock().unwrap() = Index::default();
    *s.semantica.lock().unwrap() = None;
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
    let v = s.vault()?;
    let _files = s.files.lock().unwrap();
    v.write_note(&path, &content)
}

#[tauri::command(async)]
fn save_note(path: String, expected: String, content: String, s: St) -> Result<Guardado, String> {
    let v = s.vault()?;
    let _files = s.files.lock().unwrap();
    v.save_note(&path, &expected, &content)
}

#[tauri::command(async)]
fn create_dir(parent: String, name: String, s: St) -> Result<String, String> {
    s.vault()?.create_dir(&parent, &name).map(text)
}

#[tauri::command(async)]
fn create_note(dir: String, name: String, s: St) -> Result<String, String> {
    s.vault()?.create_note(&dir, &name).map(text)
}

/// Nota nueva con nombre libre; `body` es la nota completa.
#[tauri::command(async)]
fn note_add(dir: String, title: String, body: String, s: St) -> Result<String, String> {
    vault::valid_name(&title)?;
    s.vault()?.add_note(&dir, &title, |_| body).map(text)
}

#[tauri::command(async)]
fn rename_entry(path: String, new_name: String, s: St) -> Result<String, String> {
    let v = s.vault()?;
    let _files = s.files.lock().unwrap();
    let _guard = s.subjects.lock().unwrap();
    v.rename_entry(&path, &new_name).map(text)
}

#[tauri::command(async)]
fn move_entry(path: String, dest_dir: String, s: St) -> Result<String, String> {
    let v = s.vault()?;
    let _files = s.files.lock().unwrap();
    let _guard = s.subjects.lock().unwrap();
    v.move_entry(&path, &dest_dir).map(text)
}

#[tauri::command(async)]
fn delete_entry(path: String, s: St) -> Result<(), String> {
    let v = s.vault()?;
    let _files = s.files.lock().unwrap();
    v.delete_entry(&path)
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
fn subjects_set(subjects: Vec<Subject>, base: Vec<Subject>, s: St) -> Result<Vec<Subject>, String> {
    let v = s.vault()?;
    let _guard = s.subjects.lock().unwrap();
    subjects::save(&v, subjects, &base)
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

/// Acumula las rutas cambiadas; true si se perdieron avisos y hay que revisarlo todo.
fn collect(ev: notify::Result<notify::Event>, root: &Path, out: &mut HashSet<String>) -> bool {
    let Ok(ev) = ev else { return true };
    if matches!(ev.kind, notify::EventKind::Access(_)) {
        return false;
    }
    let rescan = ev.need_rescan();
    for p in ev.paths {
        let Ok(rel) = p.strip_prefix(root) else { continue };
        let synced = rel == Path::new(".nuedu/subjects.json") || rel == Path::new(".nuedu/favorites.json");
        if !synced && rel.components().any(|c| c.as_os_str().to_string_lossy().starts_with('.')) {
            continue;
        }
        out.insert(vault::ui_path(&p));
    }
    rescan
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
            let mut rescan = collect(first, &root, &mut paths);
            // Con tope: escrituras continuas no deben dejar sin avisos a la interfaz.
            let limit = Instant::now() + Duration::from_secs(2);
            while let Some(left) = limit.checked_duration_since(Instant::now()) {
                let Ok(ev) = rx.recv_timeout(left.min(Duration::from_millis(250))) else { break };
                rescan |= collect(ev, &root, &mut paths);
            }
            // Lista vacía: el frontend revisa todo.
            if rescan {
                paths.clear();
            } else if paths.is_empty() {
                continue;
            }
            let _ = app.emit("vault-changed", paths.into_iter().collect::<Vec<String>>());
        }
    });
    Ok(())
}

/// WebKitGTK puede abortar su proceso web (visto con un lector de pantalla) y dejar la ventana
/// congelada: se recarga, como mucho una vez cada 10 s para no entrar en bucle.
#[cfg(target_os = "linux")]
fn recargar_si_muere(window: &tauri::WebviewWindow) -> tauri::Result<()> {
    use webkit2gtk::WebViewExt as _;
    window.with_webview(|w| {
        let ultima = std::cell::Cell::new(None::<Instant>);
        w.inner().connect_web_process_terminated(move |view, _| {
            if ultima.get().is_none_or(|t| t.elapsed() > Duration::from_secs(10)) {
                ultima.set(Some(Instant::now()));
                view.reload();
            }
        });
    })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(target_os = "linux")]
    if busqueda_dbus::atender() {
        return;
    }
    // La instancia única tiene que ser el primer plugin: va en `entrada`.
    let builder = entrada::registrar(tauri::Builder::default());
    plugins::registrar(builder)
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_opener::init())
        .manage(AppState::default())
        .setup(|app| {
            #[cfg(target_os = "linux")]
            if let Some(w) = app.get_webview_window("main") {
                recargar_si_muere(&w)?;
                presion::conectar(&w)?;
            }
            #[cfg(not(target_os = "linux"))]
            let _ = app;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            set_vault, vault_tree, search_vault, read_note, write_note, save_note, create_dir, create_note,
            meta_read, meta_write, last_vault_get, last_vault_set, watch_vault, rename_entry, delete_entry,
            move_entry, import_md, import_pdfs, subjects_get, subjects_set, config_get, config_set,
            save_attachment, import_image, write_text_export, note_add,
            cmd::estudio::cards_queue,
            cmd::estudio::cards_grade,
            cmd::estudio::cards_suspend,
            cmd::estudio::exam_build,
            cmd::estudio::exam_finish,
            cmd::estudio::exam_history,
            cmd::articulos::paper_fetch,
            cmd::archivos::file_import,
            cmd::archivos::file_open_external,
            cmd::archivos::file_reveal,
            cmd::archivos::media_url,
            cmd::archivos::pdf_info,
            cmd::archivos::pdf_page,
            cmd::archivos::pdf_text,
            cmd::escritorio::entradas_take,
            cmd::escritorio::seleccion_sistema,
            cmd::escritorio::integracion_estado,
            cmd::escritorio::integracion_set,
            cmd::ocr::ocr_capture,
            cmd::plugins::plugins_list,
            cmd::plugins::plugin_install,
            cmd::plugins::plugin_remove,
            cmd::plugins::plugin_set,
            cmd::plugins::plugin_data_get,
            cmd::plugins::plugin_data_set,
            cmd::semantica::semantica_estado,
            cmd::semantica::semantica_descargar,
            cmd::semantica::semantica_cancelar,
            cmd::semantica::semantica_borrar,
            cmd::semantica::search_semantica,
            cmd::semantica::etiquetas_sugerir,
            cmd::tex::tex_estado,
            cmd::tex::tex_descargar,
            cmd::tex::tex_compilar,
            cmd::tex::tex_cancelar,
            cmd::reconocer::reconocer_modelos,
            cmd::reconocer::reconocer_vision,
            cmd::reconocer::reconocer_ocr,
            cmd::tinta::tinta_trazar,
            cmd::tinta::tinta_contornos
        ])
        .run(tauri::generate_context!())
        .expect("error al arrancar la aplicación");
}
