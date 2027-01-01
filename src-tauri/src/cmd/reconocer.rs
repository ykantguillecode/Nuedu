//! Reconocimiento de lienzos: el texto lo lee un modelo de visión local o, si no, el OCR.
use nuedu_ocr::{idioma, vision};
use serde::Serialize;

#[derive(Serialize)]
pub struct Leido {
    texto: String,
    aviso: Option<String>,
    idioma: Option<&'static str>,
}

#[tauri::command(async)]
pub fn reconocer_modelos(base: String) -> Result<Vec<String>, String> {
    vision::modelos(&base)
}

#[tauri::command(async)]
pub fn reconocer_vision(base: String, modelo: String, png: Vec<u8>) -> Result<Leido, String> {
    let texto = vision::transcribir(&base, &modelo, &png)?;
    Ok(Leido { idioma: idioma(&texto), texto, aviso: None })
}

#[tauri::command(async)]
pub fn reconocer_ocr(png: Vec<u8>) -> Result<Leido, String> {
    let t = nuedu_ocr::leer_imagen(&png, &["spa", "eng"])?;
    Ok(Leido { idioma: idioma(&t.texto), texto: t.texto, aviso: t.aviso })
}
