//! Captura con `screencapture -i` y lectura con Vision.
use crate::Texto;
use objc2::AnyThread;
use objc2::rc::Retained;
use objc2_foundation::{NSArray, NSDictionary, NSString, NSURL};
use objc2_vision::{VNImageRequestHandler, VNRecognizeTextRequest, VNRequest};
use std::path::Path;
use std::process::Command;

const SIN_CAPTURA: &str = "No se pudo capturar la pantalla";
const FALLO_OCR: &str = "No se pudo leer el texto de la imagen";

pub fn capturar_y_leer(idiomas: &[&str]) -> Result<Option<Texto>, String> {
    let png = std::env::temp_dir().join(format!("nuedu-ocr-{}.png", std::process::id()));
    let _ = std::fs::remove_file(&png);
    Command::new("screencapture")
        .arg("-i")
        .arg(&png)
        .status()
        .map_err(|_| SIN_CAPTURA.to_string())?;
    // Al cancelar no se crea el fichero.
    if !png.exists() {
        return Ok(None);
    }
    let texto = leer(&png, idiomas);
    let _ = std::fs::remove_file(&png);
    texto.map(|texto| Some(Texto { texto, aviso: None }))
}

pub fn leer_imagen(png: &[u8], idiomas: &[&str]) -> Result<Texto, String> {
    let ruta = std::env::temp_dir().join(format!("nuedu-lienzo-{}.png", std::process::id()));
    std::fs::write(&ruta, png).map_err(|_| FALLO_OCR.to_string())?;
    let texto = leer(&ruta, idiomas);
    let _ = std::fs::remove_file(&ruta);
    texto.map(|texto| Texto { texto, aviso: None })
}

fn leer(png: &Path, idiomas: &[&str]) -> Result<String, String> {
    let url = NSURL::from_file_path(png).ok_or_else(|| FALLO_OCR.to_string())?;
    let codigos: Vec<Retained<NSString>> = idiomas
        .iter()
        .map(|i| NSString::from_str(if *i == "spa" { "es-ES" } else { "en-US" }))
        .collect();
    let peticion = VNRecognizeTextRequest::new();
    peticion.setRecognitionLanguages(&NSArray::from_retained_slice(&codigos));
    let gestor = unsafe {
        VNImageRequestHandler::initWithURL_options(
            VNImageRequestHandler::alloc(),
            &url,
            &NSDictionary::new(),
        )
    };
    let base: &VNRequest = &peticion;
    gestor
        .performRequests_error(&NSArray::from_slice(&[base]))
        .map_err(|_| FALLO_OCR.to_string())?;
    let lineas: Vec<String> = peticion
        .results()
        .map(|r| {
            r.iter()
                .filter_map(|o| o.topCandidates(1).firstObject())
                .map(|c| c.string().to_string())
                .collect()
        })
        .unwrap_or_default();
    Ok(lineas.join("\n"))
}
