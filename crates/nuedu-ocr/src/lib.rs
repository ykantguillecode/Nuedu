//! OCR de una zona de la pantalla o de una imagen. Cada plataforma va en su módulo.
use serde::Serialize;

#[cfg(target_os = "linux")]
mod linux;
#[cfg(target_os = "macos")]
mod macos;
#[cfg(windows)]
mod windows;
pub mod vision;

#[derive(Serialize)]
pub struct Texto {
    pub texto: String,
    pub aviso: Option<String>,
}

/// `None` si se cancela la captura. `idiomas` usa códigos de tesseract (`spa`, `eng`).
pub fn capturar_y_leer(idiomas: &[&str]) -> Result<Option<Texto>, String> {
    #[cfg(target_os = "linux")]
    let leido = linux::capturar_y_leer(idiomas);
    #[cfg(target_os = "macos")]
    let leido = macos::capturar_y_leer(idiomas);
    #[cfg(windows)]
    let leido = windows::capturar_y_leer(idiomas);
    Ok(leido?.map(|t| Texto { texto: limpiar(&t.texto), ..t }))
}

/// OCR de un PNG ya hecho (un lienzo): respaldo del modelo de visión.
pub fn leer_imagen(png: &[u8], idiomas: &[&str]) -> Result<Texto, String> {
    #[cfg(target_os = "linux")]
    let leido = linux::leer_imagen(png, idiomas);
    #[cfg(target_os = "macos")]
    let leido = macos::leer_imagen(png, idiomas);
    #[cfg(windows)]
    let leido = windows::leer_imagen(png, idiomas);
    leido.map(|t| Texto { texto: limpiar(&t.texto), ..t })
}

/// Idioma probable (código ISO 639-3); es orientativo, se enseña en la revisión.
pub fn idioma(texto: &str) -> Option<&'static str> {
    use whatlang::{Detector, Lang};
    // Pocas líneas no llegan al `is_reliable` de whatlang: se acota a lo probable y se baja el listón.
    let probables = vec![Lang::Spa, Lang::Eng, Lang::Fra, Lang::Deu, Lang::Ita, Lang::Por, Lang::Cat, Lang::Lat];
    Detector::with_allowlist(probables).detect(texto).filter(|i| i.confidence() > 0.2).map(|i| i.lang().code())
}

/// Une las líneas de un mismo párrafo y las palabras cortadas con guion.
fn limpiar(crudo: &str) -> String {
    let mut out = String::new();
    let mut parrafo_nuevo = false;
    for linea in crudo.lines().map(str::trim) {
        if linea.is_empty() {
            parrafo_nuevo = true;
            continue;
        }
        let cortada = out
            .strip_suffix('-')
            .is_some_and(|s| s.ends_with(char::is_alphabetic))
            && linea.starts_with(char::is_lowercase);
        if out.is_empty() {
        } else if parrafo_nuevo {
            out.push_str("\n\n");
        } else if es_punto(linea) {
            out.push('\n');
        } else if cortada {
            out.pop();
        } else {
            out.push(' ');
        }
        parrafo_nuevo = false;
        out.push_str(linea);
    }
    out
}

/// Viñetas y listas numeradas conservan su línea.
fn es_punto(linea: &str) -> bool {
    let resto = linea.trim_start_matches(|c: char| c.is_ascii_digit());
    if resto.len() < linea.len() {
        return resto.starts_with(". ") || resto.starts_with(") ");
    }
    ["- ", "* ", "• ", "· "].iter().any(|v| linea.starts_with(v))
}

#[cfg(test)]
mod tests {
    use super::{idioma, limpiar};

    #[test]
    fn detecta_el_idioma() {
        let es = "La célula se divide en dos células hijas que conservan el mismo material genético que la madre.";
        let en = "The cell divides into two daughter cells that keep the same genetic material as their mother.";
        assert_eq!((idioma(es), idioma(en), idioma("")), (Some("spa"), Some("eng"), None));
    }

    #[test]
    fn une_parrafos_y_guiones() {
        let crudo = "La divi-\nsión celular\nocurre así.\n\n- Profase\n- Meta-\nfase\n1. Fin\n2024 fue\n\u{c}";
        assert_eq!(
            limpiar(crudo),
            "La división celular ocurre así.\n\n- Profase\n- Metafase\n1. Fin 2024 fue"
        );
    }
}
