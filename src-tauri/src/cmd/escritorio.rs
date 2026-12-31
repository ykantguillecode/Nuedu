//! Integración con el escritorio.
#![allow(unused_variables)] // stubs
use tauri::AppHandle;

use crate::{entrada::Entrada, integracion::Integracion};

#[tauri::command(async)]
pub fn entradas_take(app: AppHandle) -> Result<Vec<Entrada>, String> {
    Err("No implementado".into())
}

#[tauri::command(async)]
pub fn seleccion_sistema(app: AppHandle) -> Result<Option<String>, String> {
    Err("No implementado".into())
}

#[tauri::command(async)]
pub fn integracion_estado(app: AppHandle) -> Result<Vec<Integracion>, String> {
    Err("No implementado".into())
}

#[tauri::command(async)]
pub fn integracion_set(app: AppHandle, id: String, activa: bool) -> Result<(), String> {
    Err("No implementado".into())
}
