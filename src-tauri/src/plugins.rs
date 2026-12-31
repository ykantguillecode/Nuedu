//! Plugins: estado y esquema `nuedu-plugin://`.
use serde::Serialize;

#[allow(dead_code)] // stub
#[derive(Serialize)]
pub struct Plugin {
    pub id: String,
    pub nombre: String,
    pub version: String,
    pub api: u32,
    pub entrada: String,
    pub permisos: Vec<String>,
    pub activo: bool,
}

/// Aquí se registra el protocolo de los plugins.
pub(crate) fn registrar(builder: tauri::Builder<tauri::Wry>) -> tauri::Builder<tauri::Wry> {
    builder
}
