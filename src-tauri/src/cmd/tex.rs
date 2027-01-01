//! Documentos LaTeX.
use std::{
    path::PathBuf,
    sync::{Mutex, atomic::Ordering},
};

use nuedu_core::vault;
use nuedu_tex::Fallo;
use tauri::{AppHandle, Emitter, Manager};

use crate::state::St;

/// Una descarga o compilación cada vez.
static TURNO: Mutex<()> = Mutex::new(());

fn dir(app: &AppHandle) -> Result<PathBuf, String> {
    app.path().app_data_dir().map(|d| d.join("tex")).map_err(|e| e.to_string())
}

/// Motor disponible: `tectonic`, `latexmk` o ninguno.
#[tauri::command(async)]
pub fn tex_estado(app: AppHandle) -> Result<Option<&'static str>, String> {
    Ok(nuedu_tex::motor(&dir(&app)?).map(|m| m.nombre()))
}

#[tauri::command(async)]
pub fn tex_descargar(app: AppHandle, s: St) -> Result<(), String> {
    let _turno = TURNO.lock().unwrap_or_else(|e| e.into_inner());
    s.tex_cancelar.store(false, Ordering::Relaxed);
    let mut avisado = 0;
    let mut progreso = |bytes: u64| {
        // Un aviso cada 256 KiB.
        if bytes >> 18 != avisado {
            avisado = bytes >> 18;
            let _ = app.emit("tex-progreso", bytes);
        }
    };
    nuedu_tex::descargar(&dir(&app)?, &mut progreso, &s.tex_cancelar)
}

/// Ruta del PDF, compilando si no está al día o si se fuerza.
#[tauri::command(async)]
pub fn tex_compilar(app: AppHandle, path: String, forzar: bool, s: St) -> Result<String, Fallo> {
    let v = s.vault()?;
    let tex = v.resolve(&path)?;
    if !vault::has_ext(&tex, "tex") {
        return Err(Fallo::from("El archivo no es un documento LaTeX".to_string()));
    }
    // Solo se ve un documento: la petición nueva cancela la anterior.
    s.tex_cancelar.store(true, Ordering::Relaxed);
    let _turno = TURNO.lock().unwrap_or_else(|e| e.into_inner());
    s.tex_cancelar.store(false, Ordering::Relaxed);
    let salida = nuedu_tex::carpeta(&v.root, &v.rel(&tex));
    let mut pdf = nuedu_tex::pdf_de(&tex, &salida);
    if forzar || !nuedu_tex::al_dia(&tex, &pdf) {
        // Sin aislamiento no basta con abrir el archivo: hace falta pedirlo.
        if !cfg!(target_os = "linux") && !forzar {
            return Err(Fallo::from("Este sistema no aísla la compilación: pulsa «Recompilar» si confías en el documento".to_string()));
        }
        let motor = nuedu_tex::motor(&dir(&app)?).ok_or_else(|| "No hay ningún motor de LaTeX".to_string())?;
        // Un `.nuedu` que sea un enlace hacia fuera no recibe la salida.
        std::fs::create_dir_all(&salida).map_err(|_| "No se pudo compilar".to_string())?;
        v.resolve(&v.rel(&salida))?;
        pdf = nuedu_tex::compilar(&motor, &tex, &salida, &s.tex_cancelar)?;
    }
    Ok(vault::ui_path(&pdf))
}

#[tauri::command(async)]
pub fn tex_cancelar(s: St) -> Result<(), String> {
    s.tex_cancelar.store(true, Ordering::Relaxed);
    Ok(())
}
