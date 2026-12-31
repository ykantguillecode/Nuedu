//! OCR de una zona de la pantalla. Cada plataforma va en su módulo.
use serde::Serialize;

#[cfg(target_os = "linux")]
mod linux;
#[cfg(target_os = "macos")]
mod macos;
#[cfg(windows)]
mod windows;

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
    use super::limpiar;

    #[test]
    fn une_parrafos_y_guiones() {
        let crudo = "La divi-\nsión celular\nocurre así.\n\n- Profase\n- Meta-\nfase\n1. Fin\n2024 fue\n\u{c}";
        assert_eq!(
            limpiar(crudo),
            "La división celular ocurre así.\n\n- Profase\n- Metafase\n1. Fin 2024 fue"
        );
    }
}
