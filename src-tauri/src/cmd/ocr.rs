//! OCR de una zona.
#![allow(unused_variables)] // stubs
use nuedu_ocr::Texto;
use tauri::AppHandle;

#[tauri::command(async)]
pub fn ocr_capture(app: AppHandle) -> Result<Option<Texto>, String> {
    Err("No implementado".into())
}
