//! Descarga por https con hash fijado: el destino solo aparece si el contenido coincide.
use std::{
    fs,
    io::{Read, Write},
    path::Path,
    sync::atomic::{AtomicBool, AtomicU64, Ordering},
    time::Duration,
};

use sha2::{Digest, Sha256};

/// `progreso` recibe los bytes acumulados; `max` corta respuestas más grandes de lo esperado.
pub fn descargar(
    url: &str,
    sha256: &str,
    destino: &Path,
    max: u64,
    progreso: &mut dyn FnMut(u64),
    cancelar: &AtomicBool,
) -> Result<(), String> {
    if !url.starts_with("https://") {
        return Err("Solo se descarga por https".into());
    }
    // shortcut: una conexión parada no atiende `cancelar` hasta que llegan datos o vence el plazo.
    let agente: ureq::Agent = ureq::Agent::config_builder()
        .https_only(true)
        .timeout_connect(Some(Duration::from_secs(15)))
        .timeout_recv_response(Some(Duration::from_secs(30)))
        .timeout_recv_body(Some(Duration::from_secs(30 * 60)))
        .user_agent(concat!("Nuedu/", env!("CARGO_PKG_VERSION")))
        .build()
        .into();
    let mut respuesta = agente.get(url).call().map_err(fallo)?;
    guardar(respuesta.body_mut().as_reader(), sha256, destino, max, progreso, cancelar)
}

fn fallo(e: impl std::fmt::Display) -> String {
    format!("No se pudo descargar: {e}")
}

fn guardar(
    mut origen: impl Read,
    sha256: &str,
    destino: &Path,
    max: u64,
    progreso: &mut dyn FnMut(u64),
    cancelar: &AtomicBool,
) -> Result<(), String> {
    if let Some(dir) = destino.parent() {
        fs::create_dir_all(dir).map_err(fallo)?;
    }
    // Nombre único: dos descargas a la vez no comparten temporal.
    static N: AtomicU64 = AtomicU64::new(0);
    let mut temporal = destino.as_os_str().to_owned();
    temporal.push(format!(".{}-{}.part", std::process::id(), N.fetch_add(1, Ordering::Relaxed)));
    let temporal = Path::new(&temporal);

    let mut escribir = || -> Result<(), String> {
        let mut fichero = fs::File::create(temporal).map_err(fallo)?;
        let mut hash = Sha256::new();
        let mut buffer = [0; 64 * 1024];
        let mut total = 0;
        loop {
            if cancelar.load(Ordering::Relaxed) {
                return Err("Descarga cancelada".into());
            }
            let n = origen.read(&mut buffer).map_err(fallo)?;
            if n == 0 {
                break;
            }
            total += n as u64;
            if total > max {
                return Err("La descarga supera el tamaño máximo".into());
            }
            hash.update(&buffer[..n]);
            fichero.write_all(&buffer[..n]).map_err(fallo)?;
            progreso(total);
        }
        let hex: String = hash.finalize().iter().map(|b| format!("{b:02x}")).collect();
        if !hex.eq_ignore_ascii_case(sha256) {
            return Err("El fichero descargado no coincide con el esperado".into());
        }
        fichero.sync_all().map_err(fallo)?;
        drop(fichero);
        fs::rename(temporal, destino).map_err(fallo)
    };
    let resultado = escribir();
    if resultado.is_err() {
        let _ = fs::remove_file(temporal);
    }
    resultado
}

#[cfg(test)]
mod tests {
    use super::*;

    const HOLA: &str = "b221d9dbb083a7f33428d7c2a3c3198ae925614d70210e28716ccaa7cd4ddb79";

    #[test]
    fn solo_deja_el_fichero_si_el_hash_coincide() {
        let dir = std::env::temp_dir().join(format!("nuedu-descarga-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        let destino = dir.join("modelo");
        let cancelar = AtomicBool::new(false);
        let probar = |hash: &str, max: u64, cancelar: &AtomicBool| {
            guardar(&b"hola"[..], hash, &destino, max, &mut |_| {}, cancelar)
        };
        let vacia = || fs::read_dir(&dir).unwrap().next().is_none();

        assert!(probar(&"0".repeat(64), 10, &cancelar).is_err() && vacia());
        assert!(probar(HOLA, 3, &cancelar).is_err() && vacia());
        assert!(probar(HOLA, 10, &AtomicBool::new(true)).is_err() && vacia());
        probar(HOLA, 10, &cancelar).unwrap();
        assert_eq!(fs::read(&destino).unwrap(), b"hola");
        assert_eq!(fs::read_dir(&dir).unwrap().count(), 1);
        assert!(descargar("http://x", HOLA, &destino, 10, &mut |_| {}, &cancelar).is_err());
        fs::remove_dir_all(&dir).unwrap();
    }
}
