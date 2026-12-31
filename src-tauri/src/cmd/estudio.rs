//! Tarjetas, repaso y exámenes.
use nuedu_core::{
    cards::Tarjeta,
    exam::{self, Opciones, Pregunta, Respuesta, Resultado, ResumenExamen},
    review::{self, Ambito, Calificacion, Cola, Estado},
    vault::Vault,
};

use crate::state::St;

/// Las tarjetas se extraen en cada petición: no hay caché que invalidar.
fn tarjetas(ambito: &Ambito, s: &St) -> Result<(Vault, Vec<Tarjeta>), String> {
    let v = s.vault()?;
    let notas = match ambito {
        Ambito::Nota { path } => vec![path.clone()],
        _ => review::notas(&s.index.lock().unwrap().tree(&v)?, ambito),
    };
    let t = review::tarjetas(&v, &notas);
    Ok((v, t))
}

#[tauri::command(async)]
pub fn cards_queue(ambito: Ambito, hoy: i64, nuevas: usize, s: St) -> Result<Cola, String> {
    let (v, t) = tarjetas(&ambito, &s)?;
    review::cola(&v, t, hoy, nuevas)
}

#[tauri::command(async)]
pub fn cards_grade(id: String, calificacion: Calificacion, hoy: i64, s: St) -> Result<Estado, String> {
    review::calificar(&s.vault()?, &id, calificacion, hoy)
}

#[tauri::command(async)]
pub fn cards_suspend(id: String, suspendida: bool, s: St) -> Result<(), String> {
    review::suspender(&s.vault()?, &id, suspendida)
}

#[tauri::command(async)]
pub fn exam_build(ambito: Ambito, opciones: Opciones, s: St) -> Result<Vec<Pregunta>, String> {
    let (_, t) = tarjetas(&ambito, &s)?;
    Ok(exam::generar(&t, &opciones))
}

#[tauri::command(async)]
pub fn exam_finish(ambito: Ambito, preguntas: Vec<Pregunta>, respuestas: Vec<Respuesta>, penalizacion: f64, segundos: u32, s: St) -> Result<Resultado, String> {
    Ok(exam::terminar(&s.vault()?, ambito, &preguntas, &respuestas, penalizacion, segundos))
}

#[tauri::command(async)]
pub fn exam_history(s: St) -> Result<Vec<ResumenExamen>, String> {
    exam::historial(&s.vault()?)
}
