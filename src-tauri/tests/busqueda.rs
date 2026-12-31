//! El servicio de búsqueda en un bus privado, activado por D-Bus y con HOME temporal.
#![cfg(target_os = "linux")]
use std::{env, fs, process::Command};

const GUION: &str = r#"
llamar() { gdbus call --session -d com.guille.nuedu.Buscador -o "$1" -m "$2" "${@:3}" || exit 1; }
llamar /krunner org.kde.krunner1.Match genetica
llamar /krunner org.kde.krunner1.Match ge
llamar /krunner org.kde.krunner1.Run /etc/passwd ""
llamar /gnome org.gnome.Shell.SearchProvider2.GetInitialResultSet "['mendel']"
llamar /gnome org.gnome.Shell.SearchProvider2.GetResultMetas "['$NOTA', '/etc/passwd']"
"#;

#[test]
fn krunner_y_gnome_por_dbus() {
    let hay = |p: &str| env::var_os("PATH").is_some_and(|v| env::split_paths(&v).any(|d| d.join(p).is_file()));
    if !["dbus-run-session", "gdbus", "bash"].into_iter().all(hay) {
        eprintln!("sin dbus-run-session o gdbus: prueba omitida");
        return;
    }
    let base = env::temp_dir().join(format!("nuedu-dbus-{}", std::process::id()));
    let (config, datos, boveda) = (base.join("config"), base.join("datos"), base.join("bóveda"));
    for d in [config.join("com.guille.nuedu"), datos.join("dbus-1/services"), boveda.join("Bio")] {
        fs::create_dir_all(d).unwrap();
    }
    fs::write(boveda.join("Bio/Genética.md"), "Leyes de Mendel\n").unwrap();
    let boveda = fs::canonicalize(boveda).unwrap();
    let sesion = format!("{{\"last_vault\":\"{}\"}}", boveda.display());
    fs::write(config.join("com.guille.nuedu/session.json"), sesion).unwrap();
    let servicio = format!(
        "[D-BUS Service]\nName=com.guille.nuedu.Buscador\nExec='{}' --servicio-busqueda\n",
        env!("CARGO_BIN_EXE_nuedu")
    );
    fs::write(datos.join("dbus-1/services/com.guille.nuedu.Buscador.service"), servicio).unwrap();

    let nota = boveda.join("Bio/Genética.md");
    let salida = Command::new("dbus-run-session")
        .args(["--", "bash", "-c", GUION])
        .env_remove("DBUS_SESSION_BUS_ADDRESS")
        .env_remove("DISPLAY")
        .env_remove("WAYLAND_DISPLAY")
        .env("HOME", &base)
        .env("XDG_CONFIG_HOME", &config)
        .env("XDG_DATA_HOME", &datos)
        .env("XDG_RUNTIME_DIR", &base)
        .env("NOTA", &nota)
        .output()
        .unwrap();
    let texto = String::from_utf8_lossy(&salida.stdout);
    let errores = String::from_utf8_lossy(&salida.stderr);
    assert!(salida.status.success(), "{texto}{errores}");
    let lineas: Vec<&str> = texto.lines().collect();
    assert_eq!(lineas.len(), 5, "{texto}");
    assert!(lineas[0].contains("Genética.md', 'Genética'") && lineas[0].contains("'subtext': <'Bio'>"), "{texto}");
    assert!(!lineas[1].contains("Gen"), "{texto}");
    assert!(lineas[3].contains("Genética.md"), "{texto}");
    assert!(lineas[4].contains("'name': <'Genética'>") && !lineas[4].contains("passwd"), "{texto}");
    fs::remove_dir_all(base).unwrap();
}
