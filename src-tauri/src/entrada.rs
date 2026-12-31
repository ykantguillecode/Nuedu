//! Vía única de entrada: argv, segunda instancia, `nuedu://` y Servicios.
use serde::Serialize;

#[allow(dead_code)] // stub
#[derive(Serialize)]
#[serde(tag = "tipo", rename_all_fields = "camelCase")]
pub enum Entrada {
    Abrir { ruta: String },
    GuardarArchivos { rutas: Vec<String> },
    GuardarTexto { texto: String, titulo: String, fuente: String },
    Seleccion,
    Ocr,
}

/// Aquí van los plugins y el arranque de la entrada; se llama antes que el resto.
pub(crate) fn registrar(builder: tauri::Builder<tauri::Wry>) -> tauri::Builder<tauri::Wry> {
    builder
}
