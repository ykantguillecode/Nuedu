//! Plugins.
#![allow(unused_variables)] // stubs
use tauri::AppHandle;

use crate::plugins::Plugin;

#[tauri::command(async)]
pub fn plugins_list(app: AppHandle) -> Result<Vec<Plugin>, String> {
    Err("No implementado".into())
}

#[tauri::command(async)]
pub fn plugin_install(app: AppHandle, src: String) -> Result<Plugin, String> {
    Err("No implementado".into())
}

#[tauri::command(async)]
pub fn plugin_remove(app: AppHandle, id: String) -> Result<(), String> {
    Err("No implementado".into())
}

#[tauri::command(async)]
pub fn plugin_set(app: AppHandle, id: String, activo: bool, permisos: Vec<String>) -> Result<(), String> {
    Err("No implementado".into())
}

#[tauri::command(async)]
pub fn plugin_data_get(app: AppHandle, id: String) -> Result<Option<String>, String> {
    Err("No implementado".into())
}

#[tauri::command(async)]
pub fn plugin_data_set(app: AppHandle, id: String, data: String) -> Result<(), String> {
    Err("No implementado".into())
}
