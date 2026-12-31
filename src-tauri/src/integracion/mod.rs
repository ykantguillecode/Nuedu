//! Menús y asociaciones del sistema; cada plataforma en su módulo.
//! Nada se instala hasta que el usuario lo activa en Ajustes.
use serde::Serialize;

#[cfg(target_os = "linux")]
mod linux;
#[cfg(target_os = "macos")]
mod macos;
#[cfg(windows)]
mod windows;

#[cfg(target_os = "linux")]
pub(crate) use linux::{estado, exe, iniciar, poner};
#[cfg(target_os = "macos")]
pub(crate) use macos::{estado, iniciar, poner};
#[cfg(windows)]
pub(crate) use windows::{estado, iniciar, poner};

#[derive(Serialize)]
pub struct Integracion {
    pub id: String,
    pub disponible: bool,
    pub instalada: bool,
}

// Atajo global (Windows y macOS); en Linux se asigna en los ajustes del escritorio.
#[cfg(any(windows, target_os = "macos"))]
mod atajo {
    use std::{fs, path::PathBuf};

    use tauri::{AppHandle, Manager, plugin::TauriPlugin};
    use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

    use super::Integracion;
    use crate::entrada::{self, Entrada};

    const TECLAS: &str = "CmdOrCtrl+Alt+Shift+N";

    pub(crate) fn atajo_plugin() -> TauriPlugin<tauri::Wry> {
        tauri_plugin_global_shortcut::Builder::new()
            .with_handler(|app, _, event| {
                if event.state() == ShortcutState::Pressed {
                    entrada::enfocar(app);
                    entrada::recibir(app, vec![Entrada::Seleccion]);
                }
            })
            .build()
    }

    fn marca(app: &AppHandle) -> Result<PathBuf, String> {
        let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
        fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        Ok(dir.join("atajo-global"))
    }

    pub(super) fn estado(app: &AppHandle) -> Integracion {
        let instalada = marca(app).is_ok_and(|m| m.exists());
        Integracion { id: "atajo".into(), disponible: true, instalada }
    }

    pub(super) fn poner(app: &AppHandle, activa: bool) -> Result<(), String> {
        let marca = marca(app)?;
        if activa {
            app.global_shortcut().register(TECLAS).map_err(|e| e.to_string())?;
            fs::write(marca, "").map_err(|e| e.to_string())
        } else {
            let _ = app.global_shortcut().unregister(TECLAS);
            if marca.exists() {
                fs::remove_file(marca).map_err(|e| e.to_string())?;
            }
            Ok(())
        }
    }

    pub(super) fn iniciar(app: &AppHandle) {
        if estado(app).instalada {
            // Si otro programa ya usa las teclas, no hay atajo en esta sesión.
            let _ = app.global_shortcut().register(TECLAS);
        }
    }
}
#[cfg(any(windows, target_os = "macos"))]
pub(crate) use atajo::atajo_plugin;
