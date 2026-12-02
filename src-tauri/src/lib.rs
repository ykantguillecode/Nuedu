use serde::Serialize;
use std::{fs, path::PathBuf, sync::Mutex, cmp::Ordering, path::Path};
use tauri::State;
use regex::Regex;
use tauri::{AppHandle, Manager};
use std::collections::HashSet;
use std::time::Duration;
use notify::{RecommendedWatcher, RecursiveMode, Watcher as _};
use tauri::Emitter;
use tauri::path::BaseDirectory;

mod pdf;

#[derive(Default)]
struct FsWatch(Mutex<Option<RecommendedWatcher>>);


#[derive(Default)]
struct Vault(Mutex<Option<PathBuf>>);


#[derive(Serialize)]
struct SearchResult {
    path: String,
    name: String,
    is_dir: bool,
    excerpt: String,
    tags: Vec<String>,
}

#[derive(Serialize)]
struct Node {
    name: String,
    path: String,
    is_dir: bool,
    modified: u64,
    icon: Option<String>,
    children: Vec<Node>,
}
fn root(v: &State<Vault>) -> Result<PathBuf, String> {
    v.0.lock().unwrap().clone().ok_or_else(|| "No hay vault abierto".to_string())
}

// Acepta ruta relativa o absoluta, pero exige que quede dentro del vault.
fn resolve(v: &State<Vault>, p: &str) -> Result<PathBuf, String> {
    let root = root(v)?;
    let full = root.join(p).canonicalize().map_err(|e| e.to_string())?;
    if full.starts_with(&root) { Ok(full) } else { Err("Ruta fuera del vault".into()) }
}

#[tauri::command]
fn set_vault(path: String, v: State<Vault>) -> Result<(), String> {
    let p = PathBuf::from(path).canonicalize().map_err(|e| e.to_string())?;
    if !p.is_dir() { return Err("No es una carpeta".into()); }
    *v.0.lock().unwrap() = Some(p);
    Ok(())
}

#[tauri::command]
fn read_note(path: String, v: State<Vault>) -> Result<String, String> {
    fs::read_to_string(resolve(&v, &path)?).map_err(|e| e.to_string())
}

#[tauri::command]
fn write_note(path: String, content: String, v: State<Vault>) -> Result<(), String> {
    fs::write(resolve(&v, &path)?, content).map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .manage(Vault::default())
        .manage(FsWatch::default())
        .invoke_handler(tauri::generate_handler![
            set_vault, vault_tree, search_vault, read_note, write_note, create_dir, create_note, import_pdf, export_note, meta_read,
            meta_write, last_vault_get, last_vault_set, watch_vault, rename_entry, delete_entry, move_entry, import_md, import_pdfs
        ])
        .run(tauri::generate_context!())
        .expect("error al arrancar la aplicación");
}

fn mtime(p: &Path) -> u64 {
    fs::metadata(p)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn natural_cmp(a: &str, b: &str) -> Ordering {
    let (mut ai, mut bi) = (a.chars().peekable(), b.chars().peekable());
    loop {
        match (ai.peek().copied(), bi.peek().copied()) {
            (None, None) => return Ordering::Equal,
            (None, _) => return Ordering::Less,
            (_, None) => return Ordering::Greater,
            (Some(x), Some(y)) if x.is_ascii_digit() && y.is_ascii_digit() => {
                let (mut n1, mut n2) = (0u64, 0u64);
                while let Some(c) = ai.peek().copied().filter(|c| c.is_ascii_digit()) {
                    n1 = n1.saturating_mul(10) + c.to_digit(10).unwrap() as u64;
                    ai.next();
                }
                while let Some(c) = bi.peek().copied().filter(|c| c.is_ascii_digit()) {
                    n2 = n2.saturating_mul(10) + c.to_digit(10).unwrap() as u64;
                    bi.next();
                }
                if n1 != n2 { return n1.cmp(&n2); }
            }
            (Some(x), Some(y)) => {
                let (xl, yl) = (x.to_lowercase().next().unwrap(), y.to_lowercase().next().unwrap());
                if xl != yl { return xl.cmp(&yl); }
                ai.next();
                bi.next();
            }
        }
    }
}


fn meta_path(v: &State<Vault>, dir: &str, name: &str) -> Result<PathBuf, String> {
    if name.is_empty() || name.contains('/') || name.contains('\\') || name.starts_with('.') {
        return Err("Nombre de metadatos no válido".into());
    }
    let dir = resolve(v, dir)?;
    let current = dir.join(".nuedu");
    for legacy_name in [".orbitrs", ".rsmd"] {
        let legacy = dir.join(legacy_name);
        if !legacy.is_dir() { continue; }
        if !current.exists() {
            fs::rename(&legacy, &current).map_err(|e| e.to_string())?;
        } else if let Ok(entries) = fs::read_dir(&legacy) {
            for entry in entries.filter_map(Result::ok) {
                let dest = current.join(entry.file_name());
                if !dest.exists() && entry.path().is_file() {
                    let _ = fs::copy(entry.path(), dest);
                }
            }
        }
    }
    Ok(current.join(name))
}

#[tauri::command]
fn meta_read(dir: String, name: String, v: State<Vault>) -> Result<Option<String>, String> {
    let p = meta_path(&v, &dir, &name)?;
    if !p.exists() { return Ok(None); }
    fs::read_to_string(p).map(Some).map_err(|e| e.to_string())
}

#[tauri::command]
fn meta_write(dir: String, name: String, content: String, v: State<Vault>) -> Result<(), String> {
    let p = meta_path(&v, &dir, &name)?;
    fs::create_dir_all(p.parent().unwrap()).map_err(|e| e.to_string())?;
    fs::write(p, content).map_err(|e| e.to_string())
}

fn session_file(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let current = dir.join("session.json");
    if !current.exists() {
        if let Some(parent) = dir.parent() {
            for legacy_name in ["com.guille.orbitrs", "com.guille.rsmd"] {
                let legacy = parent.join(legacy_name).join("session.json");
                if legacy.is_file() {
                    let _ = fs::copy(legacy, &current);
                    break;
                }
            }
        }
    }
    Ok(current)
}

#[tauri::command]
fn last_vault_get(app: AppHandle) -> Result<Option<String>, String> {
    let f = session_file(&app)?;
    if !f.exists() { return Ok(None); }
    let txt = fs::read_to_string(f).map_err(|e| e.to_string())?;
    let v: serde_json::Value = serde_json::from_str(&txt).map_err(|e| e.to_string())?;
    Ok(v.get("last_vault").and_then(|x| x.as_str()).map(String::from))
}

#[tauri::command]
fn last_vault_set(app: AppHandle, path: String) -> Result<(), String> {
    let f = session_file(&app)?;
    fs::write(f, serde_json::json!({ "last_vault": path }).to_string()).map_err(|e| e.to_string())
}

fn valid_name(name: &str) -> Result<(), String> {
    let n = name.trim();
    if n.is_empty() || n.starts_with('.') || n.contains('/') || n.contains('\\') {
        return Err("Nombre no válido".into());
    }
    Ok(())
}

#[tauri::command]
fn vault_tree(v: State<Vault>) -> Result<Vec<Node>, String> {
    build(&root(&v)?)
}

fn note_tags(text: &str) -> Vec<String> {
    let mut tags = Vec::new();
    let mut in_frontmatter = false;
    let mut in_tag_list = false;
    for (index, line) in text.lines().enumerate() {
        if index == 0 && line.trim() == "---" {
            in_frontmatter = true;
            continue;
        }
        if in_frontmatter && line.trim() == "---" { break; }
        if !in_frontmatter { break; }
        if let Some(value) = line.trim().strip_prefix("etiquetas:") {
            let value = value.trim();
            if value.starts_with('[') {
                tags.extend(value.trim_start_matches('[').trim_end_matches(']').split(',').map(|s| s.trim().trim_matches('\"').trim_matches('\'').to_string()).filter(|s| !s.is_empty()));
            } else if !value.is_empty() {
                tags.extend(value.split(',').map(|s| s.trim().trim_matches('\"').trim_matches('\'').to_string()).filter(|s| !s.is_empty()));
            } else {
                in_tag_list = true;
            }
        } else if in_tag_list {
            if let Some(tag) = line.trim().strip_prefix("- ") {
                let tag = tag.trim().trim_matches('\"').trim_matches('\'').to_string();
                if !tag.is_empty() { tags.push(tag); }
            } else if !line.trim().is_empty() {
                in_tag_list = false;
            }
        }
    }
    tags.sort_by_key(|tag| tag.to_lowercase());
    tags.dedup_by(|a, b| a.eq_ignore_ascii_case(b));
    tags
}

fn collect_search_results(dir: &Path, query: &str, results: &mut Vec<SearchResult>) -> Result<(), String> {
    for entry in fs::read_dir(dir).map_err(|e| e.to_string())?.filter_map(Result::ok) {
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        if name.starts_with('.') { continue; }
        if path.is_dir() {
            collect_search_results(&path, query, results)?;
        } else if path.extension().and_then(|e| e.to_str()).is_some_and(|e| e.eq_ignore_ascii_case("md")) {
            let content = fs::read_to_string(&path).unwrap_or_default();
            let matching_line = if query.is_empty() {
                None
            } else {
                content.lines().find(|line| line.to_lowercase().contains(query))
            };
            if query.is_empty() || matching_line.is_some() || name.to_lowercase().contains(query) {
                let excerpt = matching_line.map(|line| {
                    let line = line.trim();
                    if line.chars().count() > 180 { format!("{}…", line.chars().take(180).collect::<String>()) } else { line.to_string() }
                }).unwrap_or_default();
                results.push(SearchResult {
                    path: path.to_string_lossy().into(),
                    name: name.trim_end_matches(".md").to_string(),
                    is_dir: false,
                    excerpt,
                    tags: note_tags(&content),
                });
            }
        }
    }
    Ok(())
}

#[tauri::command]
async fn search_vault(query: String, v: State<'_, Vault>) -> Result<Vec<SearchResult>, String> {
    let root = root(&v)?;
    let query = query.trim().to_lowercase();
    tauri::async_runtime::spawn_blocking(move || {
        let mut results = Vec::new();
        collect_search_results(&root, &query, &mut results)?;
        results.sort_by(|a, b| natural_cmp(&a.name, &b.name));
        Ok(results)
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
fn create_dir(parent: String, name: String, v: State<Vault>) -> Result<String, String> {
    valid_name(&name)?;
    let path = resolve(&v, &parent)?.join(name.trim());
    if path.exists() { return Err("Ya existe".into()); }
    fs::create_dir(&path).map_err(|e| e.to_string())?;
    Ok(path.to_string_lossy().into())
}

#[tauri::command]
fn create_note(dir: String, name: String, v: State<Vault>) -> Result<String, String> {
    valid_name(&name)?;
    let title = name.trim().trim_end_matches(".md").to_string();
    let path = resolve(&v, &dir)?.join(format!("{title}.md"));
    if path.exists() { return Err("Ya existe".into()); }
    fs::write(&path, format!("# {title}\n\n")).map_err(|e| e.to_string())?;
    Ok(path.to_string_lossy().into())
}

fn is_pua(c: char) -> bool {
    ('\u{E000}'..='\u{F8FF}').contains(&c)
}

fn parse_item(l: &str, numbered: &Regex) -> (bool, String) {
    let mut ch = l.chars();
    let first = ch.next().unwrap();
    let rest = ch.as_str();
    let ws_after = rest.starts_with(char::is_whitespace);
    let known_pua = matches!(first, '\u{F0B7}' | '\u{F0A7}' | '\u{F0D8}' | '\u{F076}' | '\u{F0FC}');
    let bullet = known_pua
        || (is_pua(first) && ws_after)
        || "•◦▪●○■□‣∙➢➔►".contains(first)
        || (matches!(first, '-' | '*' | '–' | '—' | '·') && ws_after);
    if bullet && !rest.trim().is_empty() {
        return (true, format!("- {}", rest.trim_start()));
    }
    if numbered.is_match(l) {
        return (true, l.to_string());
    }
    (false, l.to_string())
}

fn indent_of(line: &str) -> usize {
    line.chars()
        .take_while(|c| c.is_whitespace())
        .map(|c| if c == '\t' { 4 } else { 1 })
        .sum()
}

fn map_symbols(s: &str) -> String {
    s.chars()
        .map(|c| match c {
            '\u{F0F0}' | '\u{F0E8}' => '→', // flechas de Wingdings
            _ => c,
        })
        .collect()
}

fn clean_text(raw: &str) -> String {
    let text = raw.replace("\r\n", "\n").replace('\u{c}', "\n\n");
    let text = map_symbols(&text);
    let numbered = Regex::new(r"^\d{1,2}[.)]\s+\S").unwrap();
    let lines: Vec<&str> = text.lines().collect();

    let mut lens: Vec<usize> = lines
        .iter()
        .map(|l| l.trim().chars().count())
        .filter(|&n| n > 0)
        .collect();
    lens.sort_unstable();
    let p90 = lens.get(lens.len().saturating_sub(1) * 9 / 10).copied().unwrap_or(80);
    let threshold = (p90 * 3 / 4).max(40);

    let mut indents: Vec<usize> = lines
        .iter()
        .filter(|l| !l.trim().is_empty() && parse_item(l.trim(), &numbered).0)
        .map(|l| indent_of(l))
        .collect();
    indents.sort_unstable();
    indents.dedup();

    let mut blocks: Vec<(bool, String)> = Vec::new();
    let mut prev_long = false;
    let mut after_blank = false;
    for line in lines {
        let l = line.trim();
        if l.is_empty() {
            after_blank = true;
            continue;
        }
        let (is_item, body) = parse_item(l, &numbered);
        let body = if is_item {
            let level = indents.iter().position(|&i| i == indent_of(line)).unwrap_or(0);
            format!("{}{}", "  ".repeat(level), body)
        } else {
            body
        };

        let starts_lower = body.chars().next().map_or(false, |c| c.is_lowercase());
        let can_join = !is_item
            && blocks.last().map_or(false, |(_, last)| {
                let ends_terminal = last
                    .trim_end()
                    .ends_with(|c: char| matches!(c, '.' | ':' | ';' | '?' | '!'));
                !ends_terminal && (starts_lower || (!after_blank && prev_long))
            });

        if can_join {
            let last = &mut blocks.last_mut().unwrap().1;
            let prev_lower = last.chars().rev().nth(1).map_or(false, |c| c.is_lowercase());
            if last.ends_with('-') && prev_lower && starts_lower {
                last.pop();
            } else {
                last.push(' ');
            }
            last.push_str(&body);
        } else {
            blocks.push((is_item, body));
        }
        prev_long = l.chars().count() >= threshold;
        after_blank = false;
    }

    let mut out = String::new();
    for (i, (item, s)) in blocks.iter().enumerate() {
        if i > 0 {
            out.push_str(if *item && blocks[i - 1].0 { "\n" } else { "\n\n" });
        }
        out.push_str(s);
    }
    Regex::new(r"(\S)[ \t]{2,}").unwrap().replace_all(out.trim(), "$1 ").to_string()
}

fn unique_path(dir: &Path, stem: &str) -> PathBuf {
    let mut p = dir.join(format!("{stem}.md"));
    let mut i = 2;
    while p.exists() {
        p = dir.join(format!("{stem} ({i}).md"));
        i += 1;
    }
    p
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


fn import_one(pdf: &Path, target_dir: &Path, lib_dir: &Path) -> Result<String, String> {
    if pdf.extension().and_then(|e| e.to_str()).map(|e| e.eq_ignore_ascii_case("pdf")) != Some(true) {
        return Err("El archivo no es un PDF".into());
    }
    let stem = pdf.file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_else(|| "PDF".into());
    let bytes = fs::read(pdf).map_err(|e| e.to_string())?;
    let raw = pdf::extraer_texto(bytes, lib_dir.to_path_buf())?;
    let text = clean_text(&raw);
    if text.is_empty() {
        return Err("El PDF no contiene texto (¿es un escaneo?)".to_string());
    }
    let note = unique_path(target_dir, &stem);
    let title = note.file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_else(|| stem.clone());
    fs::write(&note, format!("# {title}\n\n{text}\n")).map_err(|e| e.to_string())?;
    Ok(note.to_string_lossy().to_string())
}


#[tauri::command]
async fn import_pdf(app: AppHandle, pdf_path: String, dir: String, v: State<'_, Vault>) -> Result<String, String> {
    let target_dir = resolve(&v, &dir)?;
    let lib_dir = pdf_lib_dir(&app)?;
    tauri::async_runtime::spawn_blocking(move || import_one(Path::new(&pdf_path), &target_dir, &lib_dir))
        .await
        .map_err(|e| e.to_string())?
}


#[derive(Serialize)]
struct ImportResult {
    file: String,
    note: Option<String>,
    error: Option<String>,
}


#[tauri::command]
async fn import_pdfs(
    app: AppHandle,
    pdf_paths: Vec<String>,
    dir: String,
    v: State<'_, Vault>,
) -> Result<Vec<ImportResult>, String> {
    let target_dir = resolve(&v, &dir)?;
    let lib_dir = pdf_lib_dir(&app)?;
    let total = pdf_paths.len();

    tauri::async_runtime::spawn_blocking(move || {
        let mut results = Vec::with_capacity(total);
        for (i, p) in pdf_paths.into_iter().enumerate() {
            let file = Path::new(&p)
                .file_name()
                .map(|s| s.to_string_lossy().to_string())
                .unwrap_or_else(|| p.clone());
            let _ = app.emit(
                "import-progress",
                serde_json::json!({ "done": i, "total": total, "file": file }),
            );
            match import_one(Path::new(&p), &target_dir, &lib_dir) {
                Ok(note) => results.push(ImportResult { file, note: Some(note), error: None }),
                Err(e) => results.push(ImportResult { file, note: None, error: Some(e) }),
            }
        }
        let _ = app.emit(
            "import-progress",
            serde_json::json!({ "done": total, "total": total, "file": null }),
        );
        results
    })
    .await
    .map_err(|e| e.to_string())
}

#[tauri::command]
fn export_note(path: String, dest: String, format: String, v: State<Vault>) -> Result<(), String> {
    let src = resolve(&v, &path)?;
    let md = fs::read_to_string(&src).map_err(|e| e.to_string())?;
    let out = match format.as_str() {
        "md" => md,
        "html" => {
            use pulldown_cmark::{html, Options, Parser};
            let opts = Options::ENABLE_TABLES
                | Options::ENABLE_STRIKETHROUGH
                | Options::ENABLE_TASKLISTS
                | Options::ENABLE_FOOTNOTES;
            let mut body = String::new();
            html::push_html(&mut body, Parser::new_ext(strip_frontmatter(&md), opts));
            let title = src.file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
            format!(
                "<!doctype html><html lang=\"es\"><head><meta charset=\"utf-8\"><title>{title}</title>\
                 <style>body{{font-family:Inter,system-ui,sans-serif;max-width:780px;margin:2rem auto;padding:0 1rem;line-height:1.7;color:#222}}\
                 code{{background:#f2f2f2;padding:.1em .3em;border-radius:4px}}table{{border-collapse:collapse}}td,th{{border:1px solid #ccc;padding:.3em .6em}}</style>\
                 </head><body>{body}</body></html>"
            )
        }
        _ => return Err("Formato no soportado".into()),
    };
    fs::write(dest, out).map_err(|e| e.to_string())
}

fn collect(ev: notify::Result<notify::Event>, root: &Path, out: &mut HashSet<String>) {
    let Ok(ev) = ev else { return };
    if matches!(ev.kind, notify::EventKind::Access(_)) { return; }
    for p in ev.paths {
        let Ok(rel) = p.strip_prefix(root) else { continue };
        if rel.components().any(|c| c.as_os_str().to_string_lossy().starts_with('.')) { continue; }
        out.insert(p.to_string_lossy().into());
    }
}

#[tauri::command]
fn watch_vault(app: AppHandle, v: State<Vault>, w: State<FsWatch>) -> Result<(), String> {
    let root = root(&v)?;
    let (tx, rx) = std::sync::mpsc::channel::<notify::Result<notify::Event>>();
    let mut watcher = notify::recommended_watcher(tx).map_err(|e| e.to_string())?;
    watcher.watch(&root, RecursiveMode::Recursive).map_err(|e| e.to_string())?;
    *w.0.lock().unwrap() = Some(watcher);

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

#[tauri::command]
fn rename_entry(path: String, new_name: String, v: State<Vault>) -> Result<String, String> {
    valid_name(&new_name)?;
    let src = resolve(&v, &path)?;
    if src == root(&v)? { return Err("No se puede renombrar la carpeta raíz".into()); }
    let mut name = new_name.trim().to_string();
    if src.is_file() && !name.ends_with(".md") { name.push_str(".md"); }
    let dst = src.parent().ok_or("Ruta no válida")?.join(&name);
    if dst == src { return Ok(src.to_string_lossy().into()); }
    if dst.exists() { return Err("Ya existe un elemento con ese nombre".into()); }
    fs::rename(&src, &dst).map_err(|e| e.to_string())?;
    Ok(dst.to_string_lossy().into())
}

#[tauri::command]
fn delete_entry(path: String, v: State<Vault>) -> Result<(), String> {
    let p = resolve(&v, &path)?;
    if p == root(&v)? { return Err("No se puede eliminar la carpeta raíz".into()); }
    trash::delete(&p).map_err(|e| e.to_string())
}

#[tauri::command]
fn move_entry(path: String, dest_dir: String, v: State<Vault>) -> Result<String, String> {
    let src = resolve(&v, &path)?;
    let dir = resolve(&v, &dest_dir)?;
    let vault_root = root(&v)?;
    if src == vault_root { return Err("No se puede mover la carpeta raíz".into()); }
    if !dir.is_dir() { return Err("El destino no es una carpeta".into()); }
    if dir.starts_with(&src) { return Err("No se puede mover una carpeta dentro de sí misma".into()); }
    let name = src.file_name().ok_or("Ruta no válida")?;
    let dst = dir.join(name);
    if dst == src { return Ok(src.to_string_lossy().into()); }
    if dst.exists() { return Err("Ya existe un elemento con ese nombre en el destino".into()); }
    fs::rename(&src, &dst).map_err(|e| e.to_string())?;
    Ok(dst.to_string_lossy().into())
}

#[tauri::command]
fn import_md(src_path: String, dir: String, v: State<Vault>) -> Result<String, String> {
    let target = resolve(&v, &dir)?;
    let src = PathBuf::from(src_path);
    if src.extension().and_then(|e| e.to_str()).map(|e| e.eq_ignore_ascii_case("md")) != Some(true) {
        return Err("No es un archivo .md".into());
    }
    let stem = src.file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_else(|| "Nota".into());
    let dst = unique_path(&target, &stem);
    fs::copy(&src, &dst).map_err(|e| e.to_string())?;
    Ok(dst.to_string_lossy().into())
}

fn strip_frontmatter(md: &str) -> &str {
    if !(md.starts_with("---\n") || md.starts_with("---\r\n")) { return md; }
    let after = &md[md.find('\n').unwrap() + 1..];
    let mut offset = 0;
    for line in after.split_inclusive('\n') {
        if line.trim_end() == "---" { return &after[offset + line.len()..]; }
        offset += line.len();
    }
    md
}

fn read_icon(p: &Path) -> Option<String> {
    use std::io::Read;
    let mut f = fs::File::open(p).ok()?;
    let mut buf = [0u8; 1024];
    let n = f.read(&mut buf).ok()?;
    let head = String::from_utf8_lossy(&buf[..n]);
    if !head.starts_with("---") { return None; }
    for (i, line) in head.lines().enumerate() {
        if i == 0 { continue; }
        let l = line.trim_end();
        if l == "---" { break; }
        if let Some(v) = l.strip_prefix("icono:") {
            let v = v.trim().trim_matches('"').trim_matches('\'');
            if !v.is_empty() { return Some(v.to_string()); }
        }
    }
    None
}

fn read_dir_icon(p: &Path) -> Option<String> {
    let s = fs::read_to_string(p.join(".nuedu").join("icon.txt"))
        .or_else(|_| fs::read_to_string(p.join(".orbitrs").join("icon.txt")))
        .or_else(|_| fs::read_to_string(p.join(".rsmd").join("icon.txt")))
        .ok()?;
    let t = s.trim();
    if t.is_empty() { None } else { Some(t.to_string()) }
}

fn build(dir: &Path) -> Result<Vec<Node>, String> {
    let mut out = Vec::new();
    for e in fs::read_dir(dir).map_err(|e| e.to_string())?.filter_map(Result::ok) {
        let name = e.file_name().to_string_lossy().to_string();
        if name.starts_with('.') { continue; }
        let p = e.path();
        if p.is_dir() {
            out.push(Node {
                name,
                path: p.to_string_lossy().into(),
                is_dir: true,
                modified: mtime(&p),
                icon: read_dir_icon(&p),
                children: build(&p)?,
            });
        } else if name.ends_with(".md") {
            out.push(Node {
                name,
                path: p.to_string_lossy().into(),
                is_dir: false,
                modified: mtime(&p),
                icon: read_icon(&p),
                children: vec![],
            });
        }
    }
    out.sort_by(|a, b| b.is_dir.cmp(&a.is_dir).then_with(|| natural_cmp(&a.name, &b.name)));
    Ok(out)
}