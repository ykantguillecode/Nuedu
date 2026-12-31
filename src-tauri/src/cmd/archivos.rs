//! Otros archivos y visor.
use std::{
    path::{Path, PathBuf},
    sync::Mutex,
};

use nuedu_core::vault;
use nuedu_pdf::viewer::{self, Fragmento, PdfInfo};
use tauri::{AppHandle, Manager, ipc::Response};
use tauri_plugin_opener::OpenerExt;

use crate::{media::Servidor, pdf_lib_dir, state::{AppState, St}};

/// Extensiones que el sistema ejecutaría al abrirlas. La misma lista está en `fileKinds.ts`.
const EJECUTABLES: &[&str] = &[
    "exe", "bat", "cmd", "com", "ps1", "psm1", "vbs", "vbe", "js", "jse", "wsf", "msi", "msc", "lnk", "scr", "pif",
    "cpl", "hta", "reg", "jar", "desktop", "sh", "run", "bin", "app", "appimage", "command",
    "py", "pyw", "url", "scf", "ws", "wsh", "msp", "application", "appref-ms", "chm", "terminal", "tool", "workflow", "pkg",
];

fn ejecutable(path: &Path) -> bool {
    if EJECUTABLES.iter().any(|e| vault::has_ext(path, e)) {
        return true;
    }
    // Un binario de Unix no suele llevar extensión; con ella, el bit no dice nada (discos FAT).
    #[cfg(unix)]
    if path.extension().is_none() {
        use std::os::unix::fs::PermissionsExt;
        return path.metadata().is_ok_and(|m| m.permissions().mode() & 0o111 != 0);
    }
    false
}

fn pdf(s: &AppState, path: &str) -> Result<PathBuf, String> {
    let full = s.vault()?.resolve(path)?;
    if !vault::has_ext(&full, "pdf") {
        return Err("El archivo no es un PDF".into());
    }
    Ok(full)
}

#[tauri::command(async)]
pub fn file_import(src: String, dir: String, s: St) -> Result<String, String> {
    s.vault()?.import_file(&src, &dir).map(|p| vault::ui_path(&p))
}

#[tauri::command(async)]
pub fn file_open_external(app: AppHandle, path: String, s: St) -> Result<(), String> {
    let full = s.vault()?.resolve(&path)?;
    if !full.is_file() || ejecutable(&full) {
        return Err("No se abren ejecutables desde Nuedu".into());
    }
    app.opener().open_path(full.to_string_lossy(), None::<&str>).map_err(|e| e.to_string())
}

#[tauri::command(async)]
pub fn file_reveal(app: AppHandle, path: String, s: St) -> Result<(), String> {
    let full = s.vault()?.resolve(&path)?;
    app.opener().reveal_item_in_dir(full).map_err(|e| e.to_string())
}

/// URL del servidor local en Linux; en el resto, None y el front usa el protocolo `asset`.
#[tauri::command(async)]
pub fn media_url(app: AppHandle, path: String, s: St) -> Result<Option<String>, String> {
    if !cfg!(target_os = "linux") {
        return Ok(None);
    }
    static SERVIDOR: Mutex<Option<Servidor>> = Mutex::new(None);
    let v = s.vault()?;
    let rel = v.rel(&v.resolve(&path)?);
    let mut servidor = SERVIDOR.lock().unwrap();
    if servidor.is_none() {
        *servidor = Some(Servidor::iniciar(move || app.state::<AppState>().vault().ok())?);
    }
    Ok(servidor.as_ref().map(|s| s.url(&rel)))
}

#[tauri::command(async)]
pub fn pdf_info(app: AppHandle, path: String, s: St) -> Result<PdfInfo, String> {
    viewer::info(&pdf(&s, &path)?, &pdf_lib_dir(&app)?)
}

#[tauri::command(async)]
pub fn pdf_page(app: AppHandle, path: String, pagina: u32, ancho: u32, s: St) -> Result<Response, String> {
    viewer::render(&pdf(&s, &path)?, &pdf_lib_dir(&app)?, pagina, ancho).map(Response::new)
}

#[tauri::command(async)]
pub fn pdf_text(app: AppHandle, path: String, pagina: u32, s: St) -> Result<Vec<Fragmento>, String> {
    viewer::text(&pdf(&s, &path)?, &pdf_lib_dir(&app)?, pagina)
}
