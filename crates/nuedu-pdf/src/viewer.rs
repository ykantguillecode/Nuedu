//! Visor de PDF. Un único hilo es el dueño de pdfium: soltar un `Pdfium` llama a
//! `FPDF_DestroyLibrary` y tiraría los documentos abiertos, así que se crea uno y no se suelta.
use std::{
    fs,
    panic::{self, AssertUnwindSafe},
    path::{Path, PathBuf},
    sync::{Mutex, mpsc},
    thread,
    time::SystemTime,
};

use pdfium_render::prelude::*;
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

type Clave = (PathBuf, SystemTime, u64);
pub(crate) type Cache<'a> = Vec<(Clave, PdfDocument<'a>)>;
type Tarea = Box<dyn for<'a> FnOnce(&'a Pdfium, &mut Cache<'a>) + Send>;

static COLA: Mutex<Option<mpsc::Sender<Tarea>>> = Mutex::new(None);

fn cola(lib_dir: &Path) -> Result<mpsc::Sender<Tarea>, String> {
    let mut cola = COLA.lock().unwrap_or_else(|e| e.into_inner());
    if let Some(tx) = cola.as_ref() {
        return Ok(tx.clone());
    }
    let (tx, rx) = mpsc::channel::<Tarea>();
    let (listo_tx, listo) = mpsc::channel();
    let lib = Pdfium::pdfium_platform_library_name_at_path(lib_dir);
    thread::spawn(move || {
        let pdfium = match Pdfium::bind_to_library(lib).or_else(|_| Pdfium::bind_to_system_library()) {
            Ok(b) => Pdfium::new(b),
            Err(e) => return drop(listo_tx.send(Err(e.to_string()))),
        };
        let _ = listo_tx.send(Ok(()));
        let mut cache = Vec::new();
        for tarea in rx {
            tarea(&pdfium, &mut cache);
        }
    });
    listo.recv().map_err(|_| "pánico en pdfium".to_string())??;
    *cola = Some(tx.clone());
    Ok(tx)
}

/// Ejecuta `f` en el hilo de pdfium y espera su resultado.
pub(crate) fn en_pdfium<T: Send + 'static>(
    lib_dir: &Path,
    f: impl for<'a> FnOnce(&'a Pdfium, &mut Cache<'a>) -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    let (tx, rx) = mpsc::channel();
    let tarea: Tarea = Box::new(move |pdfium, cache| {
        let r = panic::catch_unwind(AssertUnwindSafe(|| f(pdfium, cache)))
            .unwrap_or_else(|_| Err("pánico en pdfium".into()));
        let _ = tx.send(r);
    });
    cola(lib_dir)?.send(tarea).map_err(|_| "pánico en pdfium".to_string())?;
    rx.recv().map_err(|_| "pánico en pdfium".to_string())?
}

/// Documento abierto, con los 2 últimos en caché mientras no cambien en disco.
fn documento<'a, 'c>(pdfium: &'a Pdfium, cache: &'c mut Cache<'a>, path: &Path) -> Result<&'c PdfDocument<'a>, String> {
    let meta = fs::metadata(path).map_err(|e| e.to_string())?;
    let clave = (path.to_path_buf(), meta.modified().unwrap_or(SystemTime::UNIX_EPOCH), meta.len());
    let entrada = match cache.iter().position(|(k, _)| *k == clave) {
        Some(i) => cache.remove(i),
        None => {
            let bytes = fs::read(path).map_err(|e| e.to_string())?;
            let doc = pdfium.load_pdf_from_byte_vec(bytes, None).map_err(|_| "No se pudo abrir el PDF".to_string())?;
            cache.retain(|(k, _)| k.0 != path);
            if cache.len() >= 2 {
                cache.remove(0);
            }
            (clave, doc)
        }
    };
    cache.push(entrada);
    Ok(&cache[cache.len() - 1].1)
}

fn pagina<'a>(doc: &PdfDocument<'a>, n: u32) -> Result<PdfPage<'a>, String> {
    let n = PdfPageIndex::try_from(n).map_err(|_| "Página no válida".to_string())?;
    doc.pages().get(n).map_err(|_| "Página no válida".to_string())
}

pub fn info(path: &Path, lib_dir: &Path) -> Result<PdfInfo, String> {
    let path = path.to_path_buf();
    en_pdfium(lib_dir, move |p, cache| {
        let sizes = documento(p, cache, &path)?.pages().page_sizes().map_err(|e| e.to_string())?;
        Ok(PdfInfo { paginas: sizes.iter().map(|r| (r.width().value, r.height().value)).collect() })
    })
}

/// Página rasterizada: ancho y alto (u32 LE) seguidos de los píxeles RGBA.
pub fn render(path: &Path, lib_dir: &Path, n: u32, ancho: u32) -> Result<Vec<u8>, String> {
    let path = path.to_path_buf();
    en_pdfium(lib_dir, move |p, cache| {
        let page = pagina(documento(p, cache, &path)?, n)?;
        let config = PdfRenderConfig::new()
            .set_target_width(ancho.clamp(16, 4096) as i32)
            .set_maximum_height(8192);
        let bitmap = page.render_with_config(&config).map_err(|e| e.to_string())?;
        let mut out = Vec::new();
        out.extend((bitmap.width() as u32).to_le_bytes());
        out.extend((bitmap.height() as u32).to_le_bytes());
        out.extend(bitmap.as_rgba_bytes());
        Ok(out)
    })
}

/// Líneas de texto de una página con su posición, para seleccionar y buscar.
pub fn text(path: &Path, lib_dir: &Path, n: u32) -> Result<Vec<Fragmento>, String> {
    const W: f32 = 10_000.0;
    let path = path.to_path_buf();
    en_pdfium(lib_dir, move |p, cache| {
        let page = pagina(documento(p, cache, &path)?, n)?;
        let h = W * page.height().value / page.width().value;
        // La conversión de pdfium ya aplica el giro y el recorte de la página.
        let config = PdfRenderConfig::new().set_target_width(W as i32);
        let punto = |x, y| page.points_to_pixels(x, y, &config).map_err(|e| e.to_string());
        let texto = page.text().map_err(|e| e.to_string())?;
        let mut out = Vec::new();
        for s in texto.segments().iter() {
            let (contenido, r) = (s.text(), s.bounds());
            if contenido.trim().is_empty() {
                continue;
            }
            let (x1, y1) = punto(r.left(), r.top())?;
            let (x2, y2) = punto(r.right(), r.bottom())?;
            out.push(Fragmento {
                x: x1.min(x2) as f32 / W,
                y: y1.min(y2) as f32 / h,
                w: (x2 - x1).abs() as f32 / W,
                h: (y2 - y1).abs() as f32 / h,
                texto: contenido,
            });
        }
        Ok(out)
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    /// PDF mínimo de una página 200×100 con "Hola" y un cuadrado rojo arriba a la izquierda.
    fn pdf() -> Vec<u8> {
        let stream = "1 0 0 rg 0 80 20 20 re f 0 g BT /F1 12 Tf 50 40 Td (Hola) Tj ET";
        let objs = [
            "<< /Type /Catalog /Pages 2 0 R >>".to_string(),
            "<< /Type /Pages /Kids [3 0 R] /Count 1 >>".to_string(),
            "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 100] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>".to_string(),
            format!("<< /Length {} >>\nstream\n{stream}\nendstream", stream.len()),
            "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>".to_string(),
        ];
        let mut out = String::from("%PDF-1.4\n");
        let mut offsets = Vec::new();
        for (i, o) in objs.iter().enumerate() {
            offsets.push(out.len());
            out += &format!("{} 0 obj\n{o}\nendobj\n", i + 1);
        }
        let xref = out.len();
        out += "xref\n0 6\n0000000000 65535 f \n";
        for o in offsets {
            out += &format!("{o:010} 00000 n \n");
        }
        out += &format!("trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n");
        out.into_bytes()
    }

    #[test]
    fn dibuja_extrae_texto_y_sobrevive_a_una_importacion() {
        let lib = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../src-tauri/libs");
        // Solo se distribuye la biblioteca de Linux.
        if !Pdfium::pdfium_platform_library_name_at_path(&lib).exists() {
            return;
        }
        let file = std::env::temp_dir().join(format!("nuedu-visor-{}.pdf", std::process::id()));
        fs::write(&file, pdf()).unwrap();
        assert_eq!(info(&file, &lib).unwrap().paginas, [(200.0, 100.0)]);
        // Importar con el visor abierto no destruye la biblioteca.
        assert!(crate::con_pdfium(pdf(), &lib).unwrap().contains("Hola"));
        let px = render(&file, &lib, 0, 200).unwrap();
        assert_eq!(&px[..8], [200, 0, 0, 0, 100, 0, 0, 0]);
        assert_eq!(&px[8..12], [255, 0, 0, 255]);
        let t = text(&file, &lib, 0).unwrap();
        assert_eq!(t[0].texto, "Hola");
        assert!((t[0].x - 0.25).abs() < 0.02 && t[0].y > 0.4 && t[0].y < 0.6, "{} {}", t[0].x, t[0].y);
        assert!(render(&file, &lib, 1, 200).is_err());
        fs::remove_file(file).unwrap();
    }
}
