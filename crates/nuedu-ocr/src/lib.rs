//! OCR de una zona de la pantalla. Cada plataforma va en su módulo.
use serde::Serialize;

#[derive(Serialize)]
pub struct Texto {
    pub texto: String,
    pub aviso: Option<String>,
}

/// `None` si se cancela la captura.
pub fn capturar_y_leer(_idiomas: &[&str]) -> Result<Option<Texto>, String> {
    Err("No implementado".into())
}
