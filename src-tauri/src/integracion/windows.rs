//! Claves del usuario (HKCU, sin administrador) escritas con `reg.exe`.
use std::{os::windows::process::CommandExt, process::Command};

use tauri::AppHandle;

use super::{Integracion, atajo};

const MENU: &str = r"HKCU\Software\Classes\*\shell\Nuedu";
const TIPO: &str = r"HKCU\Software\Classes\Nuedu.md";
const ABRIR_CON: &str = r"HKCU\Software\Classes\.md\OpenWithProgids";

fn reg(args: &[&str]) -> Result<(), String> {
    const SIN_CONSOLA: u32 = 0x0800_0000;
    let ok = Command::new("reg").args(args).creation_flags(SIN_CONSOLA).output().map_err(|e| e.to_string())?.status.success();
    if ok { Ok(()) } else { Err("No se pudo cambiar el registro de Windows".into()) }
}

fn existe(clave: &str) -> bool {
    reg(&["query", clave]).is_ok()
}

pub(crate) fn estado(app: &AppHandle) -> Result<Vec<Integracion>, String> {
    let menu = Integracion { id: "explorador".into(), disponible: true, instalada: existe(MENU) };
    Ok(vec![menu, atajo::estado(app)])
}

pub(crate) fn poner(app: &AppHandle, id: &str, activa: bool) -> Result<(), String> {
    match id {
        "atajo" => atajo::poner(app, activa),
        "explorador" if activa => {
            let exe = std::env::current_exe().map_err(|e| e.to_string())?.to_string_lossy().into_owned();
            reg(&["add", MENU, "/ve", "/d", "Guardar en Nuedu", "/f"])?;
            reg(&["add", MENU, "/v", "Icon", "/d", &exe, "/f"])?;
            // shortcut: con varios archivos marcados llega uno por instancia; agrupar si molesta.
            reg(&["add", &format!(r"{MENU}\command"), "/ve", "/d", &format!("\"{exe}\" --guardar \"%1\""), "/f"])?;
            reg(&["add", &format!(r"{TIPO}\shell\open\command"), "/ve", "/d", &format!("\"{exe}\" \"%1\""), "/f"])?;
            // Solo candidata en «Abrir con»: no se toca la aplicación por defecto.
            reg(&["add", ABRIR_CON, "/v", "Nuedu.md", "/d", "", "/f"])
        }
        "explorador" => {
            for clave in [MENU, TIPO] {
                if existe(clave) {
                    reg(&["delete", clave, "/f"])?;
                }
            }
            let _ = reg(&["delete", ABRIR_CON, "/v", "Nuedu.md", "/f"]);
            Ok(())
        }
        _ => Err("Integración desconocida".into()),
    }
}

pub(crate) fn iniciar(app: &AppHandle) {
    atajo::iniciar(app);
}
