//! OCR de una zona.
use nuedu_ocr::Texto;
use std::time::Duration;
use tauri::{AppHandle, Manager};

#[tauri::command(async)]
pub fn ocr_capture(app: AppHandle) -> Result<Option<Texto>, String> {
    let ventana = app.get_webview_window("main");
    if let Some(v) = &ventana {
        let _ = v.minimize();
        // Que termine la animación antes de capturar.
        std::thread::sleep(Duration::from_millis(300));
    }
    let leido = nuedu_ocr::capturar_y_leer(&["spa", "eng"]);
    if let Some(v) = &ventana {
        let _ = v.unminimize();
        let _ = v.set_focus();
    }
    leido
}
