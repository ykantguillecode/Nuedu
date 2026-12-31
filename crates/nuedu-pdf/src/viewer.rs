//! Visor de PDF: tamaños de página y capa de texto.
use serde::Serialize;

#[derive(Serialize)]
pub struct PdfInfo {
    /// (ancho, alto) de cada página.
    pub paginas: Vec<(f32, f32)>,
}

/// Coordenadas en fracciones de página.
#[derive(Serialize)]
pub struct Fragmento {
    pub x: f32,
    pub y: f32,
    pub w: f32,
    pub h: f32,
    pub texto: String,
}
