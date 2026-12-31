//! Tarjetas, repaso y exámenes.
#![allow(unused_variables)] // stubs
use nuedu_core::{
    exam::{Opciones, Pregunta, Respuesta, Resultado, ResumenExamen},
    review::{Ambito, Calificacion, Cola, Estado},
};

use crate::state::St;

#[tauri::command(async)]
pub fn cards_queue(ambito: Ambito, hoy: i64, nuevas: usize, s: St) -> Result<Cola, String> {
    Err("No implementado".into())
}

#[tauri::command(async)]
pub fn cards_grade(id: String, calificacion: Calificacion, hoy: i64, s: St) -> Result<Estado, String> {
    Err("No implementado".into())
}

#[tauri::command(async)]
pub fn cards_suspend(id: String, suspendida: bool, s: St) -> Result<(), String> {
    Err("No implementado".into())
}

#[tauri::command(async)]
pub fn exam_build(ambito: Ambito, opciones: Opciones, s: St) -> Result<Vec<Pregunta>, String> {
    Err("No implementado".into())
}

#[tauri::command(async)]
pub fn exam_finish(ambito: Ambito, preguntas: Vec<Pregunta>, respuestas: Vec<Respuesta>, penalizacion: f64, segundos: u32, s: St) -> Result<Resultado, String> {
    Err("No implementado".into())
}

#[tauri::command(async)]
pub fn exam_history(s: St) -> Result<Vec<ResumenExamen>, String> {
    Err("No implementado".into())
}
