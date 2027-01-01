//! Captura con el portal de escritorio (X11 y Wayland) y lectura con tesseract.
use crate::Texto;
use std::collections::HashMap;
use std::ffi::OsString;
use std::io::Write;
use std::os::unix::fs::OpenOptionsExt;
use std::os::unix::ffi::OsStringExt;
use std::path::{Path, PathBuf};
use std::process::{Command, Output};
use std::sync::atomic::{AtomicU32, Ordering};
use zbus::blocking::{Connection, Proxy};
use zbus::zvariant::{OwnedObjectPath, OwnedValue, Value};

const PORTAL: &str = "org.freedesktop.portal.Desktop";
const SIN_CAPTURA: &str = "No se pudo capturar la pantalla";
const SIN_TESSERACT: &str = "No se encontró tesseract; instala tesseract-ocr y tesseract-ocr-spa";
const FALLO_OCR: &str = "Tesseract no pudo leer la imagen";

pub fn capturar_y_leer(idiomas: &[&str]) -> Result<Option<Texto>, String> {
    // Antes de capturar: sin tesseract no tiene sentido pedir la zona.
    let instalados = instalados()?;
    let Some(png) = capturar().map_err(|_| SIN_CAPTURA.to_string())? else {
        return Ok(None);
    };
    let texto = leer(&png, idiomas, &instalados);
    let _ = std::fs::remove_file(&png);
    texto.map(Some)
}

pub fn leer_imagen(png: &[u8], idiomas: &[&str]) -> Result<Texto, String> {
    let instalados = instalados()?;
    static N: AtomicU32 = AtomicU32::new(0);
    let ruta = std::env::temp_dir().join(format!("nuedu-lienzo-{}-{}.png", std::process::id(), N.fetch_add(1, Ordering::Relaxed)));
    // Fichero nuevo y solo del usuario: /tmp es compartido.
    std::fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .mode(0o600)
        .open(&ruta)
        .and_then(|mut f| f.write_all(png))
        .map_err(|_| FALLO_OCR.to_string())?;
    let texto = leer(&ruta, idiomas, &instalados);
    let _ = std::fs::remove_file(&ruta);
    texto
}

fn capturar() -> zbus::Result<Option<PathBuf>> {
    let conn = Connection::session()?;
    let emisor = conn.unique_name().map(|n| n.trim_start_matches(':').replace('.', "_"));
    let token = format!("nuedu{}", std::process::id());
    let peticion = format!(
        "/org/freedesktop/portal/desktop/request/{}/{token}",
        emisor.unwrap_or_default()
    );
    // Suscribirse antes de llamar: la respuesta puede llegar antes de que vuelva la llamada.
    let mut respuestas = Proxy::new(&conn, PORTAL, peticion, "org.freedesktop.portal.Request")?
        .receive_signal("Response")?;
    let portal = Proxy::new(
        &conn,
        PORTAL,
        "/org/freedesktop/portal/desktop",
        "org.freedesktop.portal.Screenshot",
    )?;
    let opciones = HashMap::from([
        ("handle_token", Value::from(token.as_str())),
        ("interactive", Value::from(true)),
    ]);
    let _: OwnedObjectPath = portal.call("Screenshot", &("", opciones))?;
    let Some(mensaje) = respuestas.next() else {
        return Err(zbus::Error::InvalidReply);
    };
    let (codigo, datos): (u32, HashMap<String, OwnedValue>) = mensaje.body().deserialize()?;
    match codigo {
        0 => datos
            .get("uri")
            .and_then(|v| v.downcast_ref::<&str>().ok())
            .and_then(ruta_de_uri)
            .map(Some)
            .ok_or(zbus::Error::InvalidReply),
        1 => Ok(None), // cancelado
        _ => Err(zbus::Error::InvalidReply),
    }
}

/// `file:///…` con `%XX` a ruta.
fn ruta_de_uri(uri: &str) -> Option<PathBuf> {
    let mut trozos = uri.strip_prefix("file://")?.split('%');
    let mut bytes = trozos.next()?.as_bytes().to_vec();
    for trozo in trozos {
        bytes.push(u8::from_str_radix(trozo.get(..2)?, 16).ok()?);
        bytes.extend_from_slice(&trozo.as_bytes()[2..]);
    }
    Some(OsString::from_vec(bytes).into())
}

fn tesseract(cmd: &mut Command) -> Result<Output, String> {
    let salida = cmd.output().map_err(|_| SIN_TESSERACT.to_string())?;
    if salida.status.success() {
        Ok(salida)
    } else {
        Err(FALLO_OCR.into())
    }
}

fn instalados() -> Result<Vec<String>, String> {
    let salida = tesseract(Command::new("tesseract").arg("--list-langs"))?;
    // Tesseract 4 escribe la lista en stderr.
    let lista = [salida.stdout, salida.stderr].concat();
    Ok(String::from_utf8_lossy(&lista).lines().map(str::to_string).collect())
}

fn leer(png: &Path, idiomas: &[&str], instalados: &[String]) -> Result<Texto, String> {
    let usables: Vec<&str> = idiomas
        .iter()
        .copied()
        .filter(|i| instalados.iter().any(|x| x == i))
        .collect();
    let mut cmd = Command::new("tesseract");
    cmd.arg(png).arg("-");
    if !usables.is_empty() {
        cmd.args(["-l", &usables.join("+")]);
    }
    let salida = tesseract(&mut cmd)?;
    let aviso = (idiomas.contains(&"spa") && !usables.contains(&"spa")).then(|| {
        "Falta el español de tesseract (tesseract-ocr-spa): pueden perderse acentos".to_string()
    });
    Ok(Texto {
        texto: String::from_utf8_lossy(&salida.stdout).into_owned(),
        aviso,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn uri_con_escapes() {
        assert_eq!(
            ruta_de_uri("file:///tmp/Im%C3%A1genes/a%20b.png"),
            Some("/tmp/Imágenes/a b.png".into())
        );
        assert_eq!(ruta_de_uri("https://x"), None);
        assert_eq!(ruta_de_uri("file:///a%2"), None);
    }

    #[test]
    #[ignore = "necesita tesseract instalado"]
    fn lee_una_imagen() {
        let png = Path::new(concat!(env!("CARGO_MANIFEST_DIR"), "/tests/fixtures/texto.png"));
        let t = leer(png, &["spa", "eng"], &instalados().unwrap()).unwrap();
        assert!(crate::limpiar(&t.texto).contains("The cell divides in two daughter cells."));
    }
}
