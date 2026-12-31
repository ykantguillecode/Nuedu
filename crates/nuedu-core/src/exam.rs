//! Simulacros de examen.
use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize, Clone)]
pub enum TipoPregunta { Test, VerdaderoFalso, Corta, Desarrollo }

#[derive(Serialize, Deserialize, Clone)]
pub struct Opciones {
    pub n: usize,
    pub tipos: Vec<TipoPregunta>,
    pub semilla: u64,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct Pregunta {
    pub tipo: TipoPregunta,
    pub enunciado: String,
    pub opciones: Vec<String>,
    pub correcta: Option<usize>,
    pub respuesta: String,
    pub tarjeta: String,
    pub nota: String,
    pub linea: usize,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct Respuesta {
    pub opcion: Option<usize>,
    pub texto: String,
    /// Autoevaluación (0, ½ o 1).
    pub puntos: Option<f64>,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct Resultado {
    /// De 0 a 10.
    pub nota: f64,
    pub puntos: Vec<f64>,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct ResumenExamen {
    pub fecha: i64,
    pub nota: f64,
    pub preguntas: usize,
    pub segundos: u32,
}
