//! Búsqueda semántica y etiquetas sugeridas.
use std::{
    fs,
    path::PathBuf,
    sync::atomic::{AtomicBool, Ordering},
};

use nuedu_core::index::Node;
use nuedu_semantica::{self as semantica, Motor, Parecida};
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};

use crate::state::{AppState, St};

static DESCARGANDO: AtomicBool = AtomicBool::new(false);

fn carpeta(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    Ok(dir.join("modelos").join("blink-multilingual-64M"))
}

/// Carga el modelo si hace falta; `None` si no está descargado.
fn con_motor<T>(app: &AppHandle, s: &AppState, f: impl FnOnce(&mut Motor) -> T) -> Result<Option<T>, String> {
    let dir = carpeta(app)?;
    let mut motor = s.semantica.lock().unwrap();
    if motor.is_none() {
        if !semantica::instalado(&dir) {
            return Ok(None);
        }
        *motor = Some(Motor::cargar(&dir)?);
    }
    Ok(motor.as_mut().map(f))
}

#[derive(Serialize)]
pub struct Estado {
    instalado: bool,
    descargando: bool,
    bytes: u64,
}

#[tauri::command(async)]
pub fn semantica_estado(app: AppHandle) -> Result<Estado, String> {
    Ok(Estado {
        instalado: semantica::instalado(&carpeta(&app)?),
        descargando: DESCARGANDO.load(Ordering::SeqCst),
        bytes: semantica::BYTES,
    })
}

#[tauri::command(async)]
pub fn semantica_descargar(app: AppHandle, s: St) -> Result<(), String> {
    let dir = carpeta(&app)?;
    if DESCARGANDO.swap(true, Ordering::SeqCst) {
        return Err("Ya hay una descarga en curso".into());
    }
    s.semantica_cancelar.store(false, Ordering::Relaxed);
    let mut avisado = 0;
    let mut progreso = |n: u64| {
        // Un aviso por MiB basta para la barra.
        if n - avisado >= 1 << 20 || n == semantica::BYTES {
            avisado = n;
            let _ = app.emit("semantica-progreso", n);
        }
    };
    let resultado = semantica::descargar(&dir, &mut progreso, &s.semantica_cancelar);
    DESCARGANDO.store(false, Ordering::SeqCst);
    resultado
}

#[tauri::command(async)]
pub fn semantica_cancelar(s: St) {
    s.semantica_cancelar.store(true, Ordering::Relaxed);
}

#[tauri::command(async)]
pub fn semantica_borrar(app: AppHandle, s: St) -> Result<(), String> {
    let dir = carpeta(&app)?;
    *s.semantica.lock().unwrap() = None;
    match fs::remove_dir_all(dir) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.to_string()),
        _ => Ok(()),
    }
}

#[tauri::command(async)]
pub fn search_semantica(query: String, app: AppHandle, s: St) -> Result<Vec<Parecida>, String> {
    let v = s.vault()?;
    Ok(con_motor(&app, &s, |m| m.buscar(&v, &query, 8))?.transpose()?.unwrap_or_default())
}

fn etiquetas_de(nodos: &[Node], out: &mut Vec<String>) {
    for n in nodos {
        out.extend_from_slice(&n.tags);
        etiquetas_de(&n.children, out);
    }
}

#[tauri::command(async)]
pub fn etiquetas_sugerir(path: String, contenido: String, app: AppHandle, s: St) -> Result<Vec<String>, String> {
    let v = s.vault()?;
    let mut existentes = Vec::new();
    etiquetas_de(&s.index.lock().unwrap().tree(&v)?, &mut existentes);
    // El título (nombre del fichero) también cuenta; al final para no tapar el frontmatter.
    let titulo = std::path::Path::new(&path).file_stem().unwrap_or_default().to_string_lossy();
    let md = format!("{contenido}\n# {titulo}\n");
    con_motor(&app, &s, |m| m.etiquetas(&md, &existentes))?
        .ok_or_else(|| "Descarga el modelo en Ajustes, Herramientas locales".into())
}
