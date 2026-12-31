//! Ficheros del usuario en `~/.local/share`: lanzador, menús de Dolphin, Nautilus y Nemo, y KRunner.
use std::{
    env, fs,
    os::unix::fs::PermissionsExt,
    path::{Path, PathBuf},
    process::Command,
};

use tauri::AppHandle;

use super::Integracion;
use crate::busqueda_dbus::BUS;

/// Distingue lo que escribió Nuedu: lo demás ni se pisa ni se borra.
const MARCA: &str = "X-Nuedu-Integracion";
const IDS: [&str; 5] = ["menu", "dolphin", "nautilus", "nemo", "krunner"];

/// Argumento de `Exec=` según la especificación de ficheros `.desktop`.
fn exec_quote(s: &str) -> String {
    let mut q = String::new();
    for c in s.chars() {
        match c {
            '"' | '`' | '$' | '\\' => q.extend(['\\', c]),
            '%' => q.push_str("%%"),
            _ => q.push(c),
        }
    }
    // La barra se escapa otra vez como valor de cadena.
    format!("\"{q}\"").replace('\\', "\\\\")
}

fn sh_quote(s: &str) -> String {
    format!("'{}'", s.replace('\'', r"'\''"))
}

/// Ruta relativa a la carpeta de datos, contenido y si debe ser ejecutable.
type Fichero = (&'static str, String, bool);

/// Ficheros de cada integración; vacío si no existe.
fn ficheros(id: &str, exe: &str) -> Vec<Fichero> {
    let e = exec_quote(exe);
    vec![match id {
        // Mismo nombre que el lanzador de deb/rpm: lo sustituye en vez de duplicarlo.
        "menu" => (
            "applications/Nuedu.desktop",
            format!(
                "[Desktop Entry]\nType=Application\nName=Nuedu\nExec={e} %U\nIcon=nuedu\nTerminal=false\n\
                 Categories=Office;Education;\nMimeType=text/markdown;x-scheme-handler/nuedu;\n\
                 Actions=seleccion;ocr;\n{MARCA}=true\n\n\
                 [Desktop Action seleccion]\nName=Save selection\nName[es]=Guardar selección\nExec={e} --guardar-seleccion\n\n\
                 [Desktop Action ocr]\nName=Capture text\nName[es]=Capturar texto\nExec={e} --ocr\n"
            ),
            false,
        ),
        "dolphin" => (
            "kio/servicemenus/nuedu.desktop",
            format!(
                "[Desktop Entry]\nType=Service\nMimeType=all/allfiles;\nActions=guardar;\n{MARCA}=true\n\n\
                 [Desktop Action guardar]\nName=Save to Nuedu\nName[es]=Guardar en Nuedu\nIcon=nuedu\nExec={e} --guardar %F\n"
            ),
            true,
        ),
        "nautilus" => (
            "nautilus/scripts/Guardar en Nuedu",
            format!("#!/bin/sh\n# {MARCA}\nexec {} --guardar \"$@\"\n", sh_quote(exe)),
            true,
        ),
        "nemo" => (
            "nemo/actions/nuedu.nemo_action",
            format!(
                "[Nemo Action]\n# {MARCA}\nName=Save to Nuedu\nName[es]=Guardar en Nuedu\n\
                 Exec={} --guardar %F\nQuote=double\nSelection=notnone\nExtensions=any;\n",
                sh_quote(exe)
            ),
            false,
        ),
        // El plugin de KRunner y el servicio que D-Bus arranca al buscar.
        "krunner" => {
            return vec![
                (
                    "krunner/dbusplugins/nuedu.desktop",
                    format!(
                        "[Desktop Entry]\nType=Service\nName=Nuedu\nComment=Search notes\nComment[es]=Buscar notas\n\
                         Icon=nuedu\nX-KDE-PluginInfo-Name={BUS}\nX-KDE-PluginInfo-EnabledByDefault=true\n\
                         X-Plasma-API=DBus\nX-Plasma-DBusRunner-Service={BUS}\nX-Plasma-DBusRunner-Path=/krunner\n\
                         X-Plasma-Runner-Min-Letter-Count=3\n{MARCA}=true\n"
                    ),
                    false,
                ),
                (
                    "dbus-1/services/com.guille.nuedu.Buscador.service",
                    format!("# {MARCA}\n[D-BUS Service]\nName={BUS}\nExec={} --servicio-busqueda\n", sh_quote(exe)),
                    false,
                ),
            ];
        }
        _ => return Vec::new(),
    }]
}

fn propio(path: &Path) -> bool {
    fs::read_to_string(path).is_ok_and(|s| s.contains(MARCA))
}

fn escribir(base: &Path, exe: &str, id: &str, activa: bool) -> Result<(), String> {
    if exe.contains(['\n', '\r']) {
        return Err("Ruta no válida".into());
    }
    let ficheros = ficheros(id, exe);
    if ficheros.is_empty() {
        return Err("Integración desconocida".into());
    }
    // Se mira todo antes de tocar nada.
    let ajeno = |p: PathBuf| fs::symlink_metadata(&p).is_ok() && !propio(&p);
    if ficheros.iter().any(|(rel, ..)| ajeno(base.join(rel))) {
        return Err("Ya existe un archivo que Nuedu no creó".into());
    }
    let err = |e: std::io::Error| e.to_string();
    for (rel, contenido, ejecutable) in ficheros {
        let path = base.join(rel);
        if !activa {
            if path.exists() {
                fs::remove_file(path).map_err(err)?;
            }
            continue;
        }
        fs::create_dir_all(path.parent().ok_or("Ruta no válida")?).map_err(err)?;
        fs::write(&path, contenido).map_err(err)?;
        let modo = if ejecutable { 0o755 } else { 0o644 };
        fs::set_permissions(path, fs::Permissions::from_mode(modo)).map_err(err)?;
    }
    Ok(())
}

fn instalada(base: &Path, id: &str) -> bool {
    let ficheros = ficheros(id, "");
    !ficheros.is_empty() && ficheros.iter().all(|(rel, ..)| propio(&base.join(rel)))
}

fn base() -> Result<PathBuf, String> {
    env::var_os("XDG_DATA_HOME")
        .map(PathBuf::from)
        .filter(|p| p.is_absolute())
        .or_else(|| env::var_os("HOME").map(|h| PathBuf::from(h).join(".local/share")))
        .ok_or_else(|| "No se encuentra la carpeta del usuario".into())
}

/// En una AppImage el ejecutable vive en un montaje temporal: vale `$APPIMAGE`.
pub(crate) fn exe() -> Result<String, String> {
    if let Some(a) = appimage() {
        return Ok(a);
    }
    env::current_exe().map(|p| p.to_string_lossy().into_owned()).map_err(|e| e.to_string())
}

/// `$APPIMAGE` se hereda: solo es la nuestra si el ejecutable está dentro de su `$APPDIR`.
fn appimage() -> Option<String> {
    propia(env::var("APPIMAGE").ok(), env::var_os("APPDIR").map(PathBuf::from), env::current_exe().ok()?)
}

fn propia(appimage: Option<String>, appdir: Option<PathBuf>, exe: PathBuf) -> Option<String> {
    appimage.filter(|_| appdir.is_some_and(|d| d.is_absolute() && exe.starts_with(d)))
}

fn en_path(programa: &str) -> bool {
    env::var_os("PATH").is_some_and(|p| env::split_paths(&p).any(|d| d.join(programa).is_file()))
}

pub(crate) fn estado(_app: &AppHandle) -> Result<Vec<Integracion>, String> {
    let base = base()?;
    Ok(IDS
        .map(|id| {
            let instalada = instalada(&base, id);
            Integracion { id: id.into(), disponible: instalada || id == "menu" || en_path(id), instalada }
        })
        .into())
}

pub(crate) fn poner(_app: &AppHandle, id: &str, activa: bool) -> Result<(), String> {
    let base = base()?;
    escribir(&base, &exe()?, id, activa)?;
    if id == "menu" {
        // Para que el escritorio vea los tipos ya; si no está, lo hará al iniciar sesión.
        let _ = Command::new("update-desktop-database").arg(base.join("applications")).status();
    }
    if id == "krunner" {
        // Que D-Bus vea el servicio sin reiniciar la sesión.
        let _ = Command::new("dbus-send")
            .args(["--session", "--type=method_call", "--dest=org.freedesktop.DBus", "/", "org.freedesktop.DBus.ReloadConfig"])
            .status();
    }
    Ok(())
}

/// Una AppImage movida o actualizada cambia de ruta: se reescribe lo instalado.
pub(crate) fn iniciar(_app: &AppHandle) {
    let (Some(exe), Ok(base)) = (appimage(), base()) else { return };
    for id in IDS {
        if instalada(&base, id) {
            let _ = escribir(&base, &exe, id, true);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn appimage_heredada_de_otro_programa_no_cuenta() {
        let a = Some("/opt/Otra.AppImage".to_string());
        let montaje = Some(PathBuf::from("/tmp/.mount_x"));
        assert_eq!(propia(a.clone(), montaje.clone(), "/usr/bin/nuedu".into()), None);
        assert_eq!(propia(a.clone(), None, "/usr/bin/nuedu".into()), None);
        assert_eq!(propia(a.clone(), montaje, "/tmp/.mount_x/usr/bin/nuedu".into()), a);
    }

    #[test]
    fn instala_y_quita_sin_tocar_lo_ajeno() {
        let base = env::temp_dir().join(format!("nuedu-integracion-{}", std::process::id()));
        let exe = "/opt/mis apps/50% $x/nuedu";
        for id in IDS {
            escribir(&base, exe, id, true).unwrap();
            assert!(instalada(&base, id), "{id}");
        }
        let menu = fs::read_to_string(base.join("applications/Nuedu.desktop")).unwrap();
        assert!(menu.contains(r#"Exec="/opt/mis apps/50%% \\$x/nuedu" %U"#), "{menu}");
        let script = base.join("nautilus/scripts/Guardar en Nuedu");
        assert!(fs::metadata(&script).unwrap().permissions().mode() & 0o100 != 0);
        assert_eq!(sh_quote("a'b"), r"'a'\''b'");
        let servicio = fs::read_to_string(base.join("dbus-1/services/com.guille.nuedu.Buscador.service")).unwrap();
        assert!(servicio.contains("Exec='/opt/mis apps/50% $x/nuedu' --servicio-busqueda"), "{servicio}");

        for id in IDS {
            escribir(&base, exe, id, false).unwrap();
            assert!(!instalada(&base, id), "{id}");
        }
        fs::write(&script, "mío").unwrap();
        assert!(escribir(&base, exe, "nautilus", true).is_err());
        assert!(escribir(&base, exe, "nautilus", false).is_err());
        assert_eq!(fs::read_to_string(&script).unwrap(), "mío");
        assert!(escribir(&base, "a\nExec=x", "menu", true).is_err());
        fs::remove_dir_all(base).unwrap();
    }
}
