//! Compilación de documentos LaTeX con un motor local.
use std::{
    ffi::OsStr,
    fs,
    path::{Path, PathBuf},
    process::{Child, Command, Stdio},
    sync::atomic::{AtomicBool, Ordering},
    thread::sleep,
    time::{Duration, Instant},
};

use serde::Serialize;
use sha2::{Digest, Sha256};

const PLAZO: Duration = Duration::from_secs(10 * 60);
/// Cola del registro que se enseña en la interfaz.
const REGISTRO: usize = 64 * 1024;

/// Release de Tectonic 0.17.0 para este sistema y su sha256.
const PAQUETE: Option<(&str, &str)> = if cfg!(all(target_os = "linux", target_arch = "x86_64")) {
    Some(("x86_64-unknown-linux-musl.tar.gz", "8533d07f9ccbd7a65824b9e0459041bca34af1eb33daba48f59215593753a3b7"))
} else if cfg!(all(target_os = "macos", target_arch = "aarch64")) {
    Some(("aarch64-apple-darwin.tar.gz", "a3f1cac7c5678f01661a92212f58480ae3b0634115d880dbc59e2953ded45667"))
} else if cfg!(all(windows, target_arch = "x86_64")) {
    Some(("x86_64-pc-windows-msvc.zip", "f61ce51f0b0ade1015b7de7ef368541c5424e9756ecbd0d7af97d6d48030845f"))
} else {
    None
};

#[derive(Debug, PartialEq)]
pub enum Motor {
    Tectonic(PathBuf),
    Latexmk(PathBuf),
}

impl Motor {
    pub fn nombre(&self) -> &'static str {
        match self {
            Motor::Tectonic(_) => "tectonic",
            Motor::Latexmk(_) => "latexmk",
        }
    }

    fn orden(&self, tex: &Path, salida: &Path) -> Command {
        match self {
            Motor::Tectonic(p) => {
                let mut c = Command::new(p);
                c.args(["-X", "compile", "--untrusted", "--outdir"]).arg(salida).arg(tex);
                c
            }
            Motor::Latexmk(p) => {
                let mut c = Command::new(p);
                // `-norc`: un `latexmkrc` de la carpeta ejecutaría Perl.
                c.args(["-norc", "-pdf", "-interaction=nonstopmode", "-halt-on-error", "-no-shell-escape"]);
                let mut outdir = std::ffi::OsString::from("-outdir=");
                outdir.push(salida);
                c.arg(outdir).arg(tex);
                c
            }
        }
    }
}

#[derive(Debug, Serialize)]
pub struct Fallo {
    pub linea: Option<u32>,
    pub mensaje: String,
    pub registro: String,
}

impl From<String> for Fallo {
    fn from(mensaje: String) -> Self {
        Fallo { linea: None, mensaje, registro: String::new() }
    }
}

fn ejecutable(nombre: &str) -> String {
    format!("{nombre}{}", std::env::consts::EXE_SUFFIX)
}

/// Tectonic descargado, `tectonic` del PATH y después `latexmk`.
pub fn motor(dir_app: &Path) -> Option<Motor> {
    motor_en(dir_app, &std::env::var_os("PATH").unwrap_or_default())
}

fn motor_en(dir_app: &Path, path: &OsStr) -> Option<Motor> {
    let propio = dir_app.join(ejecutable("tectonic"));
    if propio.is_file() {
        return Some(Motor::Tectonic(propio));
    }
    // Solo entradas absolutas: una relativa podría apuntar dentro de la bóveda.
    let buscar = |n: &str| std::env::split_paths(path).filter(|d| d.is_absolute()).map(|d| d.join(ejecutable(n))).find(|p| p.is_file());
    buscar("tectonic").map(Motor::Tectonic).or_else(|| buscar("latexmk").map(Motor::Latexmk))
}

/// Descarga Tectonic en `dir_app`. Se descomprime aparte para no dejar un binario a medias.
pub fn descargar(dir_app: &Path, progreso: &mut dyn FnMut(u64), cancelar: &AtomicBool) -> Result<(), String> {
    let (fichero, sha) = PAQUETE.ok_or("No hay descarga de Tectonic para este sistema: instálalo con el gestor de paquetes")?;
    let url = format!("https://github.com/tectonic-typesetting/tectonic/releases/download/tectonic%400.17.0/tectonic-0.17.0-{fichero}");
    let paquete = dir_app.join("tectonic.paquete");
    nuedu_descarga::descargar(&url, sha, &paquete, 64 << 20, progreso, cancelar)?;
    let tmp = dir_app.join("tectonic.tmp");
    let instalar = || -> Result<(), String> {
        let fallo = |_: std::io::Error| "No se pudo instalar Tectonic".to_string();
        fs::create_dir_all(&tmp).map_err(fallo)?;
        let estado = Command::new("tar").arg("-xf").arg(&paquete).arg("-C").arg(&tmp).status().map_err(fallo)?;
        if !estado.success() {
            return Err("No se pudo descomprimir Tectonic".into());
        }
        let nombre = ejecutable("tectonic");
        fs::rename(tmp.join(&nombre), dir_app.join(&nombre)).map_err(fallo)
    };
    let resultado = instalar();
    let _ = fs::remove_dir_all(&tmp);
    let _ = fs::remove_file(&paquete);
    resultado
}

/// Carpeta de salida de un documento, oculta dentro de la bóveda.
pub fn carpeta(boveda: &Path, relativa: &str) -> PathBuf {
    let hash: String = Sha256::digest(relativa.as_bytes())[..8].iter().map(|b| format!("{b:02x}")).collect();
    boveda.join(".nuedu/tex").join(hash)
}

pub fn pdf_de(tex: &Path, salida: &Path) -> PathBuf {
    let mut nombre = tex.file_stem().unwrap_or_default().to_owned();
    nombre.push(".pdf");
    salida.join(nombre)
}

/// El PDF es posterior al `.tex`. Los `\input` cambiados se cubren con «Recompilar».
pub fn al_dia(tex: &Path, pdf: &Path) -> bool {
    let fecha = |p: &Path| p.metadata().and_then(|m| m.modified()).ok();
    fecha(pdf).zip(fecha(tex)).is_some_and(|(pdf, tex)| pdf >= tex)
}

pub fn compilar(m: &Motor, tex: &Path, salida: &Path, cancelar: &AtomicBool) -> Result<PathBuf, Fallo> {
    // El detalle del sistema va al registro; el mensaje queda traducible.
    let fallo = |e: std::io::Error| Fallo { linea: None, mensaje: "No se pudo compilar".into(), registro: e.to_string() };
    fs::create_dir_all(salida).map_err(fallo)?;
    let pdf = pdf_de(tex, salida);
    let registro = salida.join("compilacion.log");
    // Se borran antes: un PDF viejo no debe pasar por bueno, y si fueran enlaces no se escribe a través.
    let _ = fs::remove_file(&pdf);
    let _ = fs::remove_file(&registro);
    let log = fs::File::create(&registro).map_err(fallo)?;
    let mut orden = aislar(m, tex, salida)?;
    orden.stdin(Stdio::null()).stdout(log.try_clone().map_err(fallo)?).stderr(log);
    if let Some(dir) = tex.parent() {
        orden.current_dir(dir);
    }
    // Grupo propio: latexmk lanza hijos que también hay que parar.
    #[cfg(unix)]
    std::os::unix::process::CommandExt::process_group(&mut orden, 0);
    #[cfg(windows)]
    std::os::windows::process::CommandExt::creation_flags(&mut orden, 0x0800_0000); // sin consola
    let mut hijo = orden.spawn().map_err(fallo)?;

    let limite = Instant::now() + PLAZO;
    let estado = loop {
        if let Some(estado) = hijo.try_wait().map_err(fallo)? {
            break Ok(estado);
        }
        if cancelar.load(Ordering::Relaxed) {
            break Err("Compilación cancelada");
        }
        if Instant::now() > limite {
            break Err("La compilación superó los 10 minutos");
        }
        sleep(Duration::from_millis(100));
    };
    if estado.is_err() {
        matar(&mut hijo);
    }
    let bytes = fs::read(&registro).unwrap_or_default();
    let texto = String::from_utf8_lossy(&bytes[bytes.len().saturating_sub(REGISTRO)..]).into_owned();
    match estado {
        Ok(e) if e.success() && pdf.is_file() => Ok(pdf),
        resultado => {
            let _ = fs::remove_file(&pdf);
            let (linea, mensaje) = match resultado {
                Ok(_) => analizar(&texto, tex.file_name().and_then(OsStr::to_str).unwrap_or_default()),
                Err(motivo) => (None, motivo.to_string()),
            };
            Err(Fallo { linea, mensaje, registro: texto })
        }
    }
}

/// Un `.tex` ajeno puede leer cualquier ruta absoluta: en Linux el motor corre en `bwrap` y solo ve
/// el sistema, la carpeta del documento, la de salida y la caché de paquetes. Sin `bwrap` no se compila.
/// La red queda abierta porque Tectonic descarga paquetes; TeX por sí solo no puede usarla.
#[cfg(target_os = "linux")]
fn aislar(m: &Motor, tex: &Path, salida: &Path) -> Result<Command, String> {
    let path = std::env::var_os("PATH").unwrap_or_default();
    let bwrap = std::env::split_paths(&path)
        .filter(|d| d.is_absolute())
        .map(|d| d.join("bwrap"))
        .find(|p| p.is_file())
        .ok_or("Falta bubblewrap (bwrap): instálalo para compilar LaTeX aislado")?;
    let casa = PathBuf::from(std::env::var_os("HOME").ok_or("No se pudo compilar el documento")?);
    let cache = std::env::var_os("XDG_CACHE_HOME").map(PathBuf::from).unwrap_or_else(|| casa.join(".cache"));
    let paquetes = [cache.join("tectonic"), cache.join("nuedu-texmf")];
    for dir in &paquetes {
        fs::create_dir_all(dir).map_err(|_| "No se pudo compilar el documento")?;
    }
    let carpeta = tex.parent().ok_or("No se pudo compilar el documento")?;
    let (Motor::Tectonic(binario) | Motor::Latexmk(binario)) = m;

    let mut c = Command::new(bwrap);
    c.args(["--unshare-all", "--share-net", "--die-with-parent", "--new-session", "--clearenv"]);
    const SISTEMA: [&str; 6] = ["/usr", "/bin", "/sbin", "/lib", "/lib64", "/opt"];
    for dir in SISTEMA.into_iter().chain(["/etc/fonts", "/etc/ssl", "/etc/pki", "/etc/texmf", "/etc/resolv.conf", "/etc/hosts", "/etc/nsswitch.conf", "/run/systemd/resolve", "/var/lib/texmf"]) {
        c.args(["--ro-bind-try", dir, dir]);
    }
    c.args(["--proc", "/proc", "--dev", "/dev", "--tmpfs", "/tmp"]);
    // TeX Live instalado fuera del sistema: `<raíz>/bin/<arquitectura>/latexmk`.
    let raiz = binario.ancestors().nth(3).filter(|r| binario.ancestors().nth(2) == Some(&r.join("bin")) && **r != casa && r.parent().is_some());
    if let Some(raiz) = raiz {
        c.arg("--ro-bind").arg(raiz).arg(raiz);
    }
    // Si ya se ve, no se vuelve a montar: `bwrap` no puede montar sobre un enlace simbólico.
    if !SISTEMA.iter().any(|d| binario.starts_with(d)) && !raiz.is_some_and(|r| binario.starts_with(r)) {
        c.arg("--ro-bind").arg(binario).arg(binario);
    }
    c.arg("--ro-bind").arg(carpeta).arg(carpeta);
    for dir in &paquetes {
        c.arg("--bind").arg(dir).arg(dir);
    }
    // Después de la carpeta del documento: la salida puede estar dentro y necesita escritura.
    c.arg("--bind").arg(salida).arg(salida);
    c.arg("--setenv").arg("HOME").arg(&casa);
    c.arg("--setenv").arg("XDG_CACHE_HOME").arg(&cache);
    c.arg("--setenv").arg("TECTONIC_CACHE_DIR").arg(&paquetes[0]);
    c.arg("--setenv").arg("TEXMFVAR").arg(&paquetes[1]);
    let mut rutas = std::ffi::OsString::from("/usr/bin:/bin");
    if let Some(dir) = binario.parent() {
        rutas.push(":");
        rutas.push(dir);
    }
    c.arg("--setenv").arg("PATH").arg(rutas);
    for clave in ["LANG", "http_proxy", "https_proxy", "no_proxy", "HTTP_PROXY", "HTTPS_PROXY", "NO_PROXY"] {
        if let Some(valor) = std::env::var_os(clave) {
            c.arg("--setenv").arg(clave).arg(valor);
        }
    }
    let orden = m.orden(tex, salida);
    c.arg("--chdir").arg(carpeta).arg("--").arg(orden.get_program()).args(orden.get_args());
    Ok(c)
}

// shortcut: sin aislamiento fuera de Linux (se avisa en la interfaz); usar sandbox-exec o AppContainer.
#[cfg(not(target_os = "linux"))]
fn aislar(m: &Motor, tex: &Path, salida: &Path) -> Result<Command, String> {
    Ok(m.orden(tex, salida))
}

// shortcut: en Windows solo se para el proceso principal; usar un Job Object si latexmk deja hijos.
fn matar(hijo: &mut Child) {
    #[cfg(unix)]
    let _ = Command::new("kill").args(["-KILL", "--", &format!("-{}", hijo.id())]).status();
    let _ = hijo.kill();
    let _ = hijo.wait();
}

/// Primer error del registro. Tectonic: `error: c.tex:1: …`; TeX: `! …` y después `l.1`.
fn analizar(registro: &str, principal: &str) -> (Option<u32>, String) {
    let mut lineas = registro.lines();
    while let Some(l) = lineas.next() {
        if let Some(resto) = l.strip_prefix("error: ") {
            let con_linea = resto.split_once(".tex:").and_then(|(fichero, r)| {
                let (n, mensaje) = r.split_once(": ")?;
                let fichero = format!("{fichero}.tex");
                // La línea de un `\input` no es la del documento: se dice de qué fichero es.
                let mensaje = if fichero.ends_with(principal) { mensaje.into() } else { format!("{fichero}: {mensaje}") };
                Some((Some(n.parse().ok()?), mensaje))
            });
            return con_linea.unwrap_or_else(|| (None, resto.into()));
        }
        if l.starts_with("bwrap: ") {
            return (None, l.into());
        }
        if let Some(mensaje) = l.strip_prefix("! ") {
            let n = lineas.find_map(|l| l.strip_prefix("l.")?.split_whitespace().next()?.parse().ok());
            return (n, mensaje.into());
        }
    }
    (None, "La compilación falló".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temporal(nombre: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("nuedu-tex-{nombre}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn analiza_errores() {
        let t = "note: Running TeX ...\nerror: c.tex:1: Undefined control sequence\nerror: halted";
        assert_eq!(analizar(t, "c.tex"), (Some(1), "Undefined control sequence".into()));
        assert_eq!(analizar(t, "main.tex"), (Some(1), "c.tex: Undefined control sequence".into()));
        assert_eq!(analizar("! Missing $ inserted.\n<inserted text>\nl.12 x_\n", "c.tex"), (Some(12), "Missing $ inserted.".into()));
        assert_eq!(analizar("error: sin red", "c.tex"), (None, "sin red".into()));
        assert_eq!(analizar("", "c.tex").0, None);
    }

    #[test]
    fn argumentos_por_motor() {
        let args = |m: Motor| m.orden(Path::new("/b/c.tex"), Path::new("/s")).get_args().map(|a| a.to_string_lossy().into_owned()).collect::<Vec<_>>();
        assert_eq!(args(Motor::Tectonic("t".into())), ["-X", "compile", "--untrusted", "--outdir", "/s", "/b/c.tex"]);
        assert_eq!(
            args(Motor::Latexmk("l".into())),
            ["-norc", "-pdf", "-interaction=nonstopmode", "-halt-on-error", "-no-shell-escape", "-outdir=/s", "/b/c.tex"]
        );
    }

    #[test]
    fn elige_motor_y_admite_que_no_haya() {
        let dir = temporal("motor");
        let bin = dir.join("bin");
        fs::create_dir_all(&bin).unwrap();
        let path = bin.as_os_str();
        assert_eq!(motor_en(&dir, path), None);
        fs::write(bin.join(ejecutable("latexmk")), "").unwrap();
        assert_eq!(motor_en(&dir, path), Some(Motor::Latexmk(bin.join(ejecutable("latexmk")))));
        fs::write(bin.join(ejecutable("tectonic")), "").unwrap();
        assert_eq!(motor_en(&dir, path), Some(Motor::Tectonic(bin.join(ejecutable("tectonic")))));
        fs::write(dir.join(ejecutable("tectonic")), "").unwrap();
        assert_eq!(motor_en(&dir, path), Some(Motor::Tectonic(dir.join(ejecutable("tectonic")))));
        fs::remove_dir_all(&dir).unwrap();
    }

    /// Un motor falso que intenta leer fuera de la carpeta del documento.
    #[cfg(target_os = "linux")]
    #[test]
    fn el_motor_no_ve_fuera_de_la_carpeta_del_documento() {
        use std::os::unix::fs::PermissionsExt;
        // Algunos entornos de CI no permiten espacios de nombres sin privilegios.
        if !Command::new("bwrap").args(["--ro-bind", "/", "/", "true"]).status().is_ok_and(|e| e.success()) {
            return;
        }
        let dir = temporal("aislado");
        let doc = dir.join("doc");
        fs::create_dir_all(&doc).unwrap();
        fs::write(dir.join("secreto.txt"), "SECRETO").unwrap();
        fs::write(doc.join("anexo.tex"), "ANEXO").unwrap();
        fs::write(doc.join("c.tex"), "").unwrap();
        let motor = dir.join("tectonic");
        let secreto = dir.join("secreto.txt");
        // $5 es la carpeta de salida.
        fs::write(&motor, format!("#!/bin/sh\n{{ echo %PDF; cat anexo.tex; cat '{}'; echo x > robado; }} > \"$5/c.pdf\" 2>/dev/null\nexit 0\n", secreto.display())).unwrap();
        fs::set_permissions(&motor, fs::Permissions::from_mode(0o755)).unwrap();
        let pdf = compilar(&Motor::Tectonic(motor), &doc.join("c.tex"), &doc.join(".nuedu"), &AtomicBool::new(false)).unwrap();
        let texto = fs::read_to_string(pdf).unwrap();
        assert!(texto.contains("ANEXO") && !texto.contains("SECRETO"), "{texto}");
        assert!(!doc.join("robado").exists());
        // Como TeX Live: `<raíz>/bin/<arquitectura>/latexmk` es un enlace.
        let bin = dir.join("texlive/bin/x86_64");
        fs::create_dir_all(&bin).unwrap();
        fs::copy(dir.join("tectonic"), dir.join("texlive/motor.sh")).unwrap();
        std::os::unix::fs::symlink("../../motor.sh", bin.join("tectonic")).unwrap();
        compilar(&Motor::Tectonic(bin.join("tectonic")), &doc.join("c.tex"), &doc.join(".nuedu"), &AtomicBool::new(false)).unwrap();
        fs::remove_dir_all(&dir).unwrap();
    }

    /// Descarga Tectonic y paquetes de la red: `cargo test -p nuedu-tex -- --ignored`.
    #[test]
    #[ignore]
    fn compila_un_documento_completo() {
        let dir = temporal("real");
        let cancelar = AtomicBool::new(false);
        descargar(&dir, &mut |_| {}, &cancelar).unwrap();
        let m = motor(&dir).unwrap();
        assert_eq!(m, Motor::Tectonic(dir.join(ejecutable("tectonic"))));

        let tex = dir.join("apuntes de física.tex");
        fs::write(dir.join("anexo.tex"), "Texto del anexo.\n").unwrap();
        fs::write(
            &tex,
            r"\documentclass{article}
\usepackage[spanish]{babel}
\usepackage{amsmath,tikz}
% babel en español activa `>`: sin esta librería TikZ no compila las flechas.
\usetikzlibrary{babel}
\title{Cinemática}
\begin{document}
\maketitle
\section{Movimiento}\label{sec:mov}
Véase la sección~\ref{sec:mov}.
\begin{equation} x(t) = x_0 + v_0 t + \tfrac{1}{2} a t^2 \end{equation}
\begin{tikzpicture}\draw[->] (0,0) -- (3,2);\end{tikzpicture}
\input{anexo}
\end{document}
",
        )
        .unwrap();
        let salida = carpeta(&dir, "apuntes de física.tex");
        let pdf = compilar(&m, &tex, &salida, &cancelar).unwrap_or_else(|f| panic!("{}\n{}", f.mensaje, f.registro));
        assert!(fs::read(&pdf).unwrap().starts_with(b"%PDF"));
        assert!(al_dia(&tex, &pdf));

        // Un error da la línea y no deja el PDF anterior.
        fs::write(&tex, "\\documentclass{article}\n\\begin{document}\n\\nodefinido\n\\end{document}\n").unwrap();
        let f = compilar(&m, &tex, &salida, &cancelar).unwrap_err();
        assert_eq!((f.linea, f.mensaje.as_str()), (Some(3), "Undefined control sequence"));
        assert!(!pdf.exists());

        let f = compilar(&m, &tex, &salida, &AtomicBool::new(true)).unwrap_err();
        assert_eq!(f.mensaje, "Compilación cancelada");
        fs::remove_dir_all(&dir).unwrap();
    }
}
