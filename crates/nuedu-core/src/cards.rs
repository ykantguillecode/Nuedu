//! Tarjetas extraídas de las notas.
use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize, Clone)]
pub enum TipoTarjeta { Manual, Definicion, Hueco, Lista, Tabla, Formula }

#[derive(Serialize, Deserialize, Clone)]
pub struct Tarjeta {
    pub id: String,
    pub tipo: TipoTarjeta,
    pub pregunta: String,
    pub respuesta: String,
    /// Ruta de interfaz de la nota.
    pub nota: String,
    pub linea: usize,
    /// Encabezado bajo el que está.
    pub contexto: String,
}
