//! Integración con el escritorio.
use tauri::AppHandle;

use crate::{
    entrada::{self, Entrada},
    integracion::{self, Integracion},
};

#[tauri::command(async)]
pub fn entradas_take() -> Result<Vec<Entrada>, String> {
    Ok(entrada::tomar())
}

/// Selección primaria en Linux. Windows y macOS no la tienen: el front usa el portapapeles.
#[tauri::command(async)]
pub fn seleccion_sistema(app: AppHandle) -> Result<Option<String>, String> {
    #[cfg(target_os = "linux")]
    {
        // En Wayland solo se puede leer con la ventana enfocada.
        entrada::enfocar(&app);
        std::thread::sleep(std::time::Duration::from_millis(200));
        let (tx, rx) = std::sync::mpsc::channel();
        app.run_on_main_thread(move || {
            let text = gtk::Clipboard::get(&gtk::gdk::SELECTION_PRIMARY).wait_for_text();
            let _ = tx.send(text.map(|s| s.to_string()));
        })
        .map_err(|e| e.to_string())?;
        let text = rx.recv_timeout(std::time::Duration::from_secs(3)).unwrap_or(None);
        Ok(text.filter(|s| !s.trim().is_empty()))
    }
    #[cfg(not(target_os = "linux"))]
    {
        let _ = app;
        Ok(None)
    }
}

#[tauri::command(async)]
pub fn integracion_estado(app: AppHandle) -> Result<Vec<Integracion>, String> {
    integracion::estado(&app)
}

#[tauri::command(async)]
pub fn integracion_set(app: AppHandle, id: String, activa: bool) -> Result<(), String> {
    integracion::poner(&app, &id, activa)
}
