//! Estado compartido por los comandos.
use std::sync::Mutex;

use notify::RecommendedWatcher;
use nuedu_core::{index::Index, vault::Vault};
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
}

impl AppState {
    pub fn vault(&self) -> Result<Vault, String> {
        self.vault.lock().unwrap().clone().ok_or_else(|| "No hay vault abierto".into())
    }
}

pub(crate) type St<'a> = State<'a, AppState>;
