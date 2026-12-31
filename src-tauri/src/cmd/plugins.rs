//! Plugins.
use std::path::Path;

use tauri::{AppHandle, Manager};

use crate::plugins::{self, Plugin, dirs};
use crate::state::AppState;

#[tauri::command(async)]
pub fn plugins_list(app: AppHandle) -> Result<Vec<Plugin>, String> {
    let mut list = plugins::list(&dirs(&app)?)?;
    if plugins::desactivados() {
        list.iter_mut().for_each(|p| p.activo = false);
    }
    Ok(list)
}

#[tauri::command(async)]
pub fn plugin_install(app: AppHandle, src: String) -> Result<Plugin, String> {
    let boveda = app.state::<AppState>().vault().ok().map(|v| v.root);
    plugins::install(&dirs(&app)?, Path::new(&src), boveda.as_deref())
}

#[tauri::command(async)]
pub fn plugin_remove(app: AppHandle, id: String) -> Result<(), String> {
    plugins::remove(&dirs(&app)?, &id)
}

#[tauri::command(async)]
pub fn plugin_set(app: AppHandle, id: String, activo: bool, permisos: Vec<String>) -> Result<(), String> {
    plugins::set(&dirs(&app)?, &id, activo, permisos)
}

#[tauri::command(async)]
pub fn plugin_data_get(app: AppHandle, id: String) -> Result<Option<String>, String> {
    plugins::data_get(&dirs(&app)?, &id)
}

#[tauri::command(async)]
pub fn plugin_data_set(app: AppHandle, id: String, data: String) -> Result<(), String> {
    plugins::data_set(&dirs(&app)?, &id, &data)
}
