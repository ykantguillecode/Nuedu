//! Estado compartido por los comandos.
use std::sync::{Mutex, atomic::AtomicBool};

use notify::RecommendedWatcher;
use nuedu_core::{index::Index, vault::Vault};
use nuedu_semantica::Motor;
use tauri::State;

#[derive(Default)]
pub(crate) struct AppState {
    pub vault: Mutex<Option<Vault>>,
    pub index: Mutex<Index>,
    /// Serializa guardar, renombrar, mover y borrar. Se toma antes que `subjects`.
    pub files: Mutex<()>,
    /// Serializa las lecturas-modificaciones de subjects.json.
    pub subjects: Mutex<()>,
    pub watcher: Mutex<Option<RecommendedWatcher>>,
    /// Se carga en la primera búsqueda.
    pub semantica: Mutex<Option<Motor>>,
    #[allow(dead_code)] // hasta que exista la descarga del modelo
    pub semantica_cancelar: AtomicBool,
    /// Cancela la descarga o la compilación en curso.
    #[allow(dead_code)] // hasta que exista la compilación
    pub tex_cancelar: AtomicBool,
}

impl AppState {
    pub fn vault(&self) -> Result<Vault, String> {
        self.vault.lock().unwrap().clone().ok_or_else(|| "No hay vault abierto".into())
    }
}

pub(crate) type St<'a> = State<'a, AppState>;
