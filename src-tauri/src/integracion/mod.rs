//! Menús y asociaciones del sistema; cada plataforma en su módulo.
use serde::Serialize;

#[allow(dead_code)] // stub
#[derive(Serialize)]
pub struct Integracion {
    pub id: String,
    pub disponible: bool,
    pub instalada: bool,
}
