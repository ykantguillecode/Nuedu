//! Repaso espaciado.
use serde::{Deserialize, Serialize};

use crate::cards::Tarjeta;

#[derive(Serialize, Deserialize, Clone)]
#[serde(tag = "tipo", rename_all = "lowercase")]
pub enum Ambito {
    Boveda,
    Asignatura { id: String },
    Parcial { asignatura: String, id: String },
    Nota { path: String },
}

#[derive(Serialize, Deserialize, Clone)]
pub struct Estado {
    pub facilidad: f32,
    pub intervalo: u32,
    pub repeticiones: u32,
    pub lapsos: u32,
    /// Día local desde 1970.
    pub vence: i64,
    pub suspendida: bool,
}

#[derive(Serialize, Deserialize, Clone)]
pub enum Calificacion { Otra, Dificil, Bien, Facil }

#[derive(Serialize, Deserialize, Clone)]
pub struct Cola {
    pub tarjetas: Vec<Tarjeta>,
    pub pendientes: usize,
    pub nuevas: usize,
    pub total: usize,
}
