//! Artículos por DOI o PubMed.
use serde::Serialize;

pub enum Ref {
    Doi(String),
    Pmid(String),
}

#[derive(Serialize)]
pub struct Articulo {
    pub titulo: String,
    pub autores: Vec<String>,
    pub revista: String,
    pub anio: Option<i32>,
    pub doi: Option<String>,
    pub pmid: Option<String>,
    pub resumen: Option<String>,
    pub url: String,
}

pub fn reconocer(_s: &str) -> Option<Ref> {
    None
}

pub fn descargar(_r: &Ref) -> Result<Articulo, String> {
    Err("No implementado".into())
}
