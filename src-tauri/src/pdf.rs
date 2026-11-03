use pdfium_render::prelude::*;
use std::{panic, path::Path};

fn con_pdf_extract(bytes: &[u8]) -> Result<String, String> {
    panic::catch_unwind(|| pdf_extract::extract_text_from_mem(bytes))
        .map_err(|_| "pánico en pdf-extract".to_string())?
        .map_err(|e| e.to_string())
}

fn con_pdfium(bytes: &[u8], lib_dir: &Path) -> Result<String, String> {
    panic::catch_unwind(|| -> Result<String, String> {
        let bindings = Pdfium::bind_to_library(
            Pdfium::pdfium_platform_library_name_at_path(lib_dir),
        )
        .or_else(|_| Pdfium::bind_to_system_library())
        .map_err(|e| e.to_string())?;
        let pdfium = Pdfium::new(bindings);
        let doc = pdfium
            .load_pdf_from_byte_slice(bytes, None)
            .map_err(|e| e.to_string())?;
        let mut out = String::new();
        for page in doc.pages().iter() {
            let texto = page.text().map_err(|e| e.to_string())?.all();
            out.push_str(&texto);
            out.push_str("\n\n");
        }
        Ok(out)
    })
    .map_err(|_| "pánico en pdfium".to_string())?
}

pub fn extraer_texto(bytes: Vec<u8>, lib_dir: std::path::PathBuf) -> Result<String, String> {
    let primero = con_pdf_extract(&bytes);
    match primero {
        Ok(t) if !t.trim().is_empty() => Ok(t),
        _ => con_pdfium(&bytes, &lib_dir).and_then(|t| {
            if t.trim().is_empty() {
                Err("El PDF no contiene texto (¿es un escaneo?)".into())
            } else { Ok(t) }
        }),
    }
}