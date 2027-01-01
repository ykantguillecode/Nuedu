//! Trazo del lienzo: la geometría vive en `nuedu-tinta`.
use nuedu_tinta::{Entrada, Punto, Trazado};

#[tauri::command(async)]
pub fn tinta_trazar(entradas: Vec<Entrada>, grosor: f64, fin: bool) -> Trazado {
    nuedu_tinta::trazar(&entradas, grosor, fin)
}

/// Recalcula contornos al abrir un lienzo y al mover una selección.
#[tauri::command(async)]
pub fn tinta_contornos(trazos: Vec<(Vec<Punto>, f64)>) -> Vec<String> {
    trazos.iter().map(|(puntos, grosor)| nuedu_tinta::contorno(puntos, *grosor)).collect()
}
