//! Otros archivos y visor.
#![allow(unused_variables)] // stubs
use nuedu_pdf::viewer::{Fragmento, PdfInfo};
use tauri::{AppHandle, ipc::Response};

use crate::state::St;

#[tauri::command(async)]
pub fn file_import(src: String, dir: String, s: St) -> Result<String, String> {
    Err("No implementado".into())
}

#[tauri::command(async)]
pub fn file_open_external(app: AppHandle, path: String, s: St) -> Result<(), String> {
    Err("No implementado".into())
}

#[tauri::command(async)]
pub fn file_reveal(app: AppHandle, path: String, s: St) -> Result<(), String> {
    Err("No implementado".into())
}

#[tauri::command(async)]
pub fn media_url(app: AppHandle, path: String, s: St) -> Result<Option<String>, String> {
    Err("No implementado".into())
}

#[tauri::command(async)]
pub fn pdf_info(app: AppHandle, path: String, s: St) -> Result<PdfInfo, String> {
    Err("No implementado".into())
}

#[tauri::command(async)]
pub fn pdf_page(app: AppHandle, path: String, pagina: u32, ancho: u32, s: St) -> Result<Response, String> {
    Err("No implementado".into())
}

#[tauri::command(async)]
pub fn pdf_text(app: AppHandle, path: String, pagina: u32, s: St) -> Result<Vec<Fragmento>, String> {
    Err("No implementado".into())
}
