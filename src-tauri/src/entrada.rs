//! Vía única de entrada: argv, segunda instancia, `nuedu://` y Servicios.
//! Cualquier web puede abrir `nuedu://`: solo admite abrir una ruta de la bóveda o guardar
//! texto, y el front pide siempre confirmación.
use std::{
    path::{Path, PathBuf},
    sync::Mutex,
};

use nuedu_core::vault::ui_path;
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, Url};

#[derive(Debug, PartialEq, Serialize)]
#[serde(tag = "tipo", rename_all_fields = "camelCase")]
pub enum Entrada {
    /// Ruta absoluta si viene del sistema; relativa a la bóveda solo si viene de un enlace.
    Abrir { ruta: String },
    GuardarArchivos { rutas: Vec<String> },
    GuardarTexto { texto: String, titulo: String, fuente: String },
    Seleccion,
    Ocr,
}

const MAX_TEXTO: usize = 100_000;

static COLA: Mutex<Vec<Entrada>> = Mutex::new(Vec::new());

pub(crate) fn tomar() -> Vec<Entrada> {
    std::mem::take(&mut COLA.lock().unwrap())
}

pub(crate) fn recibir(app: &AppHandle, entradas: Vec<Entrada>) {
    if entradas.is_empty() {
        return;
    }
    COLA.lock().unwrap().extend(entradas);
    let _ = app.emit("entrada", ());
}

pub(crate) fn enfocar(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

fn es_enlace(s: &str) -> bool {
    s.get(..6).is_some_and(|p| p.eq_ignore_ascii_case("nuedu:"))
}

/// Ruta relativa sin salidas de la bóveda ni carpetas ocultas.
fn relativa(s: &str) -> bool {
    !s.is_empty()
        && !s.contains(['\\', '\0'])
        && s.as_bytes().get(1) != Some(&b':')
        && s.split('/').all(|p| !p.is_empty() && !p.starts_with('.'))
}

pub(crate) fn de_enlace(s: &str) -> Option<Entrada> {
    // Con todo codificado, un carácter ocupa hasta 3 bytes.
    if s.len() > 4 * MAX_TEXTO {
        return None;
    }
    let url = Url::parse(s).ok().filter(|u| u.scheme() == "nuedu")?;
    let campo = |k: &str| url.query_pairs().find(|(n, _)| n == k).map(|(_, v)| v.into_owned()).unwrap_or_default();
    match url.host_str()? {
        "abrir" => {
            let ruta = campo("ruta");
            relativa(&ruta).then_some(Entrada::Abrir { ruta })
        }
        "guardar" => {
            let (texto, titulo, fuente) = (campo("texto"), campo("titulo"), campo("url"));
            if texto.trim().is_empty() || texto.len() + titulo.len() + fuente.len() > MAX_TEXTO {
                return None;
            }
            // Solo direcciones web como fuente, ya normalizadas (sin saltos de línea ni espacios).
            let fuente = Url::parse(&fuente)
                .ok()
                .filter(|u| matches!(u.scheme(), "http" | "https"))
                .map(String::from)
                .unwrap_or_default();
            Some(Entrada::GuardarTexto { texto, titulo, fuente })
        }
        _ => None,
    }
}

fn archivo(arg: &str, cwd: &Path) -> Option<String> {
    let path = match Url::parse(arg) {
        Ok(u) if u.scheme() == "file" => u.to_file_path().ok()?,
        _ => cwd.join(arg),
    };
    // Canónica como las rutas del árbol; en Windows `canonicalize` añade `\\?\`.
    let full: PathBuf = if cfg!(windows) { None } else { path.canonicalize().ok() }
        .or_else(|| std::path::absolute(&path).ok())?;
    Some(ui_path(&full))
}

/// Argumentos sin el nombre del programa.
pub(crate) fn analizar(args: &[String], cwd: &Path) -> Vec<Entrada> {
    // Si hay un enlace, el resto se ignora: un enlace con comillas podría colar opciones (Windows).
    if args.iter().any(|a| es_enlace(a)) {
        return args.iter().find(|a| es_enlace(a)).and_then(|a| de_enlace(a)).into_iter().collect();
    }
    let mut out = Vec::new();
    let mut args = args.iter();
    while let Some(a) = args.next() {
        match a.as_str() {
            "--guardar" => {
                let rutas: Vec<String> = args.by_ref().filter_map(|a| archivo(a, cwd)).collect();
                if !rutas.is_empty() {
                    out.push(Entrada::GuardarArchivos { rutas });
                }
            }
            "--guardar-seleccion" => out.push(Entrada::Seleccion),
            "--ocr" => out.push(Entrada::Ocr),
            _ if a.starts_with('-') => {}
            _ => out.extend(archivo(a, cwd).map(|ruta| Entrada::Abrir { ruta })),
        }
    }
    out
}

/// Aquí van los plugins y el arranque de la entrada; se llama antes que el resto.
pub(crate) fn registrar(builder: tauri::Builder<tauri::Wry>) -> tauri::Builder<tauri::Wry> {
    // La instancia única, la primera.
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, args, cwd| {
        enfocar(app);
        recibir(app, analizar(args.get(1..).unwrap_or_default(), Path::new(&cwd)));
    }));
    #[cfg(any(windows, target_os = "macos"))]
    let builder = builder.plugin(crate::integracion::atajo_plugin());
    builder.plugin(
        tauri::plugin::Builder::<tauri::Wry>::new("entrada")
            .setup(|app, _| {
                let args: Vec<String> = std::env::args_os().skip(1).map(|a| a.to_string_lossy().into_owned()).collect();
                recibir(app, analizar(&args, &std::env::current_dir().unwrap_or_default()));
                crate::integracion::iniciar(app);
                Ok(())
            })
            .on_event(|_app, _event| {
                // macOS no usa argv para archivos ni enlaces.
                #[cfg(target_os = "macos")]
                if let tauri::RunEvent::Opened { urls } = _event {
                    let entradas = urls
                        .iter()
                        .filter_map(|u| match u.scheme() {
                            "file" => archivo(u.as_str(), Path::new("/")).map(|ruta| Entrada::Abrir { ruta }),
                            _ => de_enlace(u.as_str()),
                        })
                        .collect();
                    recibir(_app, entradas);
                }
            })
            .build(),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn args(a: &[&str]) -> Vec<Entrada> {
        analizar(&a.iter().map(|s| s.to_string()).collect::<Vec<_>>(), Path::new("/no/existe"))
    }

    #[test]
    fn argv() {
        let abs = |p: &str| archivo(p, Path::new("/no/existe")).unwrap();
        assert_eq!(args(&["a b.md", "--sin-plugins", "--ocr"]), [Entrada::Abrir { ruta: abs("a b.md") }, Entrada::Ocr]);
        assert_eq!(args(&["--guardar-seleccion"]), [Entrada::Seleccion]);
        assert_eq!(args(&["--guardar", "-x.pdf", "b"]), [Entrada::GuardarArchivos { rutas: vec![abs("-x.pdf"), abs("b")] }]);
        assert_eq!(args(&["--guardar"]), []);
    }

    #[test]
    fn enlaces() {
        assert_eq!(de_enlace("nuedu://abrir?ruta=Bio%2Fa%20b.md"), Some(Entrada::Abrir { ruta: "Bio/a b.md".into() }));
        assert_eq!(
            de_enlace("nuedu://guardar?texto=hola%0Aadi%C3%B3s&titulo=T&url=https%3A%2F%2Fx.org%2Fa%0Ab"),
            Some(Entrada::GuardarTexto { texto: "hola\nadiós".into(), titulo: "T".into(), fuente: "https://x.org/ab".into() })
        );
        assert!(matches!(
            de_enlace("nuedu://guardar?texto=a&url=javascript%3Aalert(1)"),
            Some(Entrada::GuardarTexto { fuente, .. }) if fuente.is_empty()
        ));
    }

    #[test]
    fn enlaces_hostiles() {
        for url in [
            "nuedu://abrir?ruta=%2Fetc%2Fpasswd",
            "nuedu://abrir?ruta=..%2F..%2Fx",
            "nuedu://abrir?ruta=a%2F..%2Fx",
            "nuedu://abrir?ruta=C%3A%5Cx",
            "nuedu://abrir?ruta=.nuedu%2Fconfig.json",
            "nuedu://abrir",
            "nuedu://ocr",
            "nuedu://seleccion",
            "nuedu://guardar?texto=",
            "https://abrir?ruta=a",
        ] {
            assert_eq!(de_enlace(url), None, "{url}");
        }
        assert_eq!(de_enlace(&format!("nuedu://guardar?texto={}", "a".repeat(MAX_TEXTO + 1))), None);
        // Opciones coladas junto a un enlace.
        assert_eq!(args(&["nuedu://abrir?ruta=a.md", "--guardar", "/etc/passwd", "--ocr"]), [Entrada::Abrir { ruta: "a.md".into() }]);
        assert_eq!(args(&["--guardar", "/etc/passwd", "NUEDU://ocr"]), []);
    }
}
