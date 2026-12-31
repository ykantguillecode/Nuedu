//! Plugins: instalación, estado y esquema `nuedu-plugin://`.
//!
//! Se instalan copiándolos a `app_data_dir/plugins/<id>`; nunca se cargan desde la bóveda.
use std::{
    collections::BTreeMap,
    fs,
    path::{Component, Path, PathBuf},
    sync::Mutex,
};

use nuedu_core::vault;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, http};

const PERMISOS: [&str; 4] = ["nota.leer", "nota.escribir", "boveda.leer", "boveda.escribir"];
const MAX_BYTES: u64 = 20 * 1024 * 1024;
const MAX_ENTRADAS: usize = 1000;
const MAX_DATOS: usize = 1024 * 1024;
const SDK: &str = include_str!("../resources/nuedu-sdk.js");
const CSP: &str = "default-src 'none'; \
    script-src nuedu-plugin: http://nuedu-plugin.localhost 'wasm-unsafe-eval'; \
    style-src nuedu-plugin: http://nuedu-plugin.localhost 'unsafe-inline'; \
    img-src nuedu-plugin: http://nuedu-plugin.localhost data: blob:; \
    connect-src nuedu-plugin: http://nuedu-plugin.localhost; \
    form-action 'none'; base-uri 'none'; webrtc 'block'; sandbox allow-scripts";

#[derive(Serialize)]
pub struct Plugin {
    pub id: String,
    pub nombre: String,
    pub version: String,
    pub api: u32,
    pub entrada: String,
    pub permisos: Vec<String>,
    pub activo: bool,
}

#[derive(Deserialize)]
struct Manifiesto {
    id: String,
    nombre: String,
    version: String,
    api: u32,
    entrada: String,
    #[serde(default)]
    permisos: Vec<String>,
}

#[derive(Default, Deserialize, Serialize)]
struct Estado {
    activo: bool,
    permisos: Vec<String>,
}

type Estados = BTreeMap<String, Estado>;

/// Dónde vive cada cosa; en los tests, una carpeta temporal.
pub(crate) struct Dirs {
    /// Código de los plugins.
    pub code: PathBuf,
    /// Datos que guardan (`<id>.json`).
    pub data: PathBuf,
    /// `plugins.json`: activados y permisos aceptados.
    pub state: PathBuf,
}

/// Serializa las escrituras de estado, datos e instalación.
static LOCK: Mutex<()> = Mutex::new(());

pub(crate) fn dirs(app: &AppHandle) -> Result<Dirs, String> {
    let data = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let config = app.path().app_config_dir().map_err(|e| e.to_string())?;
    Ok(Dirs { code: data.join("plugins"), data: data.join("plugins-data"), state: config.join("plugins.json") })
}

/// `nuedu --sin-plugins`: salida si un plugin cuelga la app.
pub(crate) fn desactivados() -> bool {
    std::env::args_os().any(|a| a == "--sin-plugins")
}

fn valid_id(id: &str) -> bool {
    (1..=40).contains(&id.len()) && id.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}

/// Ruta relativa hecha solo de nombres: sin raíz, `..`, `\` ni unidades de Windows.
fn safe_rel(rel: &str) -> bool {
    !rel.is_empty()
        && !rel.contains(['\\', ':', '\0'])
        && rel.split('/').all(|p| !p.is_empty() && p != "." && p != "..")
        && Path::new(rel).components().all(|c| matches!(c, Component::Normal(_)))
}

fn manifest(dir: &Path) -> Result<Manifiesto, String> {
    let path = dir.join("plugin.json");
    let meta = fs::symlink_metadata(&path).map_err(|_| "Falta plugin.json")?;
    if !meta.is_file() || meta.len() > 64 * 1024 {
        return Err("plugin.json no válido".into());
    }
    let txt = fs::read_to_string(&path).map_err(|e| e.to_string())?;
    let mut m: Manifiesto = serde_json::from_str(&txt).map_err(|_| "plugin.json no válido")?;
    if !valid_id(&m.id) {
        return Err("Identificador de plugin no válido".into());
    }
    let short = |s: &str, max: usize| !s.trim().is_empty() && s.chars().count() <= max && !s.chars().any(char::is_control);
    if !short(&m.nombre, 80) || !short(&m.version, 20) {
        return Err("plugin.json no válido".into());
    }
    if m.api != 1 {
        return Err("El plugin necesita otra versión de la API".into());
    }
    if !safe_rel(&m.entrada) || !m.entrada.ends_with(".html") || !dir.join(&m.entrada).is_file() {
        return Err("La entrada del plugin no es válida".into());
    }
    if m.permisos.iter().any(|p| !PERMISOS.contains(&p.as_str())) {
        return Err("El plugin pide un permiso desconocido".into());
    }
    m.permisos.sort();
    m.permisos.dedup();
    Ok(m)
}

/// Copia sin seguir enlaces, con tope de tamaño y de número de ficheros.
fn copy_tree(src: &Path, dst: &Path, bytes: &mut u64, count: &mut usize) -> Result<(), String> {
    fs::create_dir(dst).map_err(|e| e.to_string())?;
    for entry in fs::read_dir(src).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let kind = entry.file_type().map_err(|e| e.to_string())?;
        *count += 1;
        if *count > MAX_ENTRADAS {
            return Err("El plugin tiene demasiados archivos".into());
        }
        let to = dst.join(entry.file_name());
        if kind.is_dir() {
            copy_tree(&entry.path(), &to, bytes, count)?;
        } else if kind.is_file() {
            // Se cuenta lo leído, no lo que dijera antes el sistema de archivos.
            use std::io::Read as _;
            let file = fs::File::open(entry.path()).map_err(|e| e.to_string())?;
            let mut out = fs::File::create_new(&to).map_err(|e| e.to_string())?;
            let left = MAX_BYTES - *bytes;
            let n = std::io::copy(&mut file.take(left + 1), &mut out).map_err(|e| e.to_string())?;
            if n > left {
                return Err("El plugin ocupa más de 20 MB".into());
            }
            *bytes += n;
        } else {
            return Err("El plugin contiene enlaces o archivos especiales".into());
        }
    }
    Ok(())
}

fn states(d: &Dirs) -> Estados {
    // Ilegible: todo desactivado, que es lo seguro.
    fs::read_to_string(&d.state).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default()
}

fn save_states(d: &Dirs, s: &Estados) -> Result<(), String> {
    if let Some(parent) = d.state.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let json = serde_json::to_string_pretty(s).map_err(|e| e.to_string())?;
    vault::write_atomic(&d.state, json.as_bytes()).map_err(|e| e.to_string())
}

fn to_plugin(m: Manifiesto, s: &Estados) -> Plugin {
    // Si los permisos cambiaron desde que se aceptaron, se vuelve a preguntar.
    let activo = s.get(&m.id).is_some_and(|e| e.activo && e.permisos == m.permisos);
    Plugin { id: m.id, nombre: m.nombre, version: m.version, api: m.api, entrada: m.entrada, permisos: m.permisos, activo }
}

fn installed(d: &Dirs, id: &str) -> Result<Manifiesto, String> {
    if !valid_id(id) {
        return Err("Identificador de plugin no válido".into());
    }
    let m = manifest(&d.code.join(id))?;
    if m.id != id {
        return Err("plugin.json no válido".into());
    }
    Ok(m)
}

pub(crate) fn list(d: &Dirs) -> Result<Vec<Plugin>, String> {
    let entries = match fs::read_dir(&d.code) {
        Ok(e) => e,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(e) => return Err(e.to_string()),
    };
    let s = states(d);
    let mut out: Vec<Plugin> = entries
        .flatten()
        .filter_map(|e| installed(d, e.file_name().to_str()?).ok())
        .map(|m| to_plugin(m, &s))
        .collect();
    out.sort_by(|a, b| a.id.cmp(&b.id));
    Ok(out)
}

/// Instala o actualiza. Siempre queda desactivado: el código es nuevo y se vuelve a aceptar.
pub(crate) fn install(d: &Dirs, src: &Path, boveda: Option<&Path>) -> Result<Plugin, String> {
    let _lock = LOCK.lock().unwrap();
    let src = src.canonicalize().map_err(|e| e.to_string())?;
    if boveda.and_then(|v| v.canonicalize().ok()).is_some_and(|v| src.starts_with(v)) {
        return Err("No se instalan plugins desde la bóveda".into());
    }
    manifest(&src)?; // antes de copiar nada
    fs::create_dir_all(&d.code).map_err(|e| e.to_string())?;
    let tmp = d.code.join(".instalando"); // con punto: nunca es un id
    let _ = fs::remove_dir_all(&tmp);
    let copied = copy_tree(&src, &tmp, &mut 0, &mut 0).and_then(|()| manifest(&tmp));
    let m = match copied {
        Ok(m) => m,
        Err(e) => {
            let _ = fs::remove_dir_all(&tmp);
            return Err(e);
        }
    };
    let mut s = states(d);
    s.remove(&m.id);
    save_states(d, &s)?;
    let dst = d.code.join(&m.id);
    if dst.exists() {
        fs::remove_dir_all(&dst).map_err(|e| e.to_string())?;
    }
    fs::rename(&tmp, &dst).map_err(|e| e.to_string())?;
    Ok(to_plugin(m, &s))
}

pub(crate) fn remove(d: &Dirs, id: &str) -> Result<(), String> {
    let _lock = LOCK.lock().unwrap();
    if !valid_id(id) {
        return Err("Identificador de plugin no válido".into());
    }
    let mut s = states(d);
    s.remove(id);
    save_states(d, &s)?;
    fs::remove_dir_all(d.code.join(id)).map_err(|e| e.to_string())?;
    let data = d.data.join(format!("{id}.json"));
    if data.exists() {
        fs::remove_file(data).map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// `permisos` son los que el usuario ha visto: al activar deben ser los del manifiesto.
pub(crate) fn set(d: &Dirs, id: &str, activo: bool, mut permisos: Vec<String>) -> Result<(), String> {
    let _lock = LOCK.lock().unwrap();
    let m = installed(d, id)?;
    permisos.sort();
    permisos.dedup();
    if activo && permisos != m.permisos {
        return Err("Los permisos del plugin han cambiado".into());
    }
    let mut s = states(d);
    s.insert(id.into(), Estado { activo, permisos });
    save_states(d, &s)
}

pub(crate) fn data_get(d: &Dirs, id: &str) -> Result<Option<String>, String> {
    installed(d, id)?;
    match fs::read_to_string(d.data.join(format!("{id}.json"))) {
        Ok(t) => Ok(Some(t)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

pub(crate) fn data_set(d: &Dirs, id: &str, data: &str) -> Result<(), String> {
    let _lock = LOCK.lock().unwrap();
    installed(d, id)?;
    if data.len() > MAX_DATOS {
        return Err("Los datos del plugin superan 1 MB".into());
    }
    fs::create_dir_all(&d.data).map_err(|e| e.to_string())?;
    vault::write_atomic(&d.data.join(format!("{id}.json")), data.as_bytes()).map_err(|e| e.to_string())
}

/// Contenido de `/<id>/<fichero>`; solo de plugins activos.
fn file(d: &Dirs, url_path: &str) -> Option<(&'static str, Vec<u8>)> {
    let path = vault::percent_decode(url_path.strip_prefix('/')?).ok()?;
    let (id, rel) = path.split_once('/')?;
    if !safe_rel(rel) || !to_plugin(installed(d, id).ok()?, &states(d)).activo {
        return None;
    }
    if rel == "nuedu-sdk.js" {
        return Some(("text/javascript", SDK.into()));
    }
    let root = d.code.join(id).canonicalize().ok()?;
    let full = root.join(rel).canonicalize().ok()?;
    if !full.starts_with(&root) {
        return None;
    }
    let ext = full.extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase();
    let mime = match ext.as_str() {
        "html" => "text/html; charset=utf-8",
        "js" | "mjs" => "text/javascript",
        "css" => "text/css",
        "json" => "application/json",
        "wasm" => "application/wasm",
        "svg" => "image/svg+xml",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        _ => "application/octet-stream",
    };
    Some((mime, fs::read(full).ok()?))
}

fn respond(found: Option<(&'static str, Vec<u8>)>) -> http::Response<Vec<u8>> {
    let status = if found.is_some() { 200 } else { 404 };
    let (mime, body) = found.unwrap_or(("text/plain", Vec::new()));
    http::Response::builder()
        .status(status)
        .header("Content-Type", mime)
        .header("Content-Security-Policy", CSP)
        .header("X-Content-Type-Options", "nosniff")
        // El iframe tiene origen opaco: sin esto no cargan módulos ES ni WASM.
        .header("Access-Control-Allow-Origin", "*")
        .body(body)
        .expect("cabeceras fijas")
}

/// Aquí se registra el protocolo de los plugins.
pub(crate) fn registrar(builder: tauri::Builder<tauri::Wry>) -> tauri::Builder<tauri::Wry> {
    builder.register_uri_scheme_protocol("nuedu-plugin", |ctx, request| {
        let found = dirs(ctx.app_handle())
            .ok()
            .filter(|_| !desactivados())
            .and_then(|d| file(&d, request.uri().path()));
        respond(found)
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn setup(name: &str) -> (PathBuf, Dirs) {
        let root = std::env::temp_dir().join(format!("nuedu-plugins-{}-{name}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).unwrap();
        let d = Dirs { code: root.join("code"), data: root.join("data"), state: root.join("cfg/plugins.json") };
        (root, d)
    }

    fn plugin(root: &Path, dir: &str, json: &str) -> PathBuf {
        let p = root.join(dir);
        fs::create_dir_all(&p).unwrap();
        fs::write(p.join("plugin.json"), json).unwrap();
        fs::write(p.join("index.html"), "<p>hola</p>").unwrap();
        p
    }

    fn json(id: &str, entrada: &str, permisos: &str) -> String {
        format!(r#"{{"id":"{id}","nombre":"P","version":"1","api":1,"entrada":"{entrada}","permisos":{permisos}}}"#)
    }

    #[test]
    fn manifiestos_hostiles() {
        let (root, d) = setup("manifiesto");
        fs::write(root.join("fuera.html"), "x").unwrap();
        let bad = [
            json("../x", "index.html", "[]"),
            json("A", "index.html", "[]"),
            json("", "index.html", "[]"),
            json(&"a".repeat(41), "index.html", "[]"),
            json("ok", "../fuera.html", "[]"),
            json("ok", "/etc/passwd", "[]"),
            json("ok", "plugin.json", "[]"),
            json("ok", "no.html", "[]"),
            json("ok", "index.html", r#"["red"]"#),
            json("ok", "index.html", "[]").replace(r#""api":1"#, r#""api":2"#),
            "{".into(),
        ];
        for (i, m) in bad.iter().enumerate() {
            let src = plugin(&root, &format!("m{i}"), m);
            assert!(install(&d, &src, None).is_err(), "{m}");
        }
        assert!(list(&d).unwrap().is_empty());
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn instalacion_estado_y_servidor() {
        let (root, d) = setup("servidor");
        let src = plugin(&root, "src", &json("uno", "index.html", r#"["nota.leer"]"#));
        fs::write(root.join("secreto"), "s").unwrap();

        // Nunca desde la bóveda.
        assert!(install(&d, &src, Some(&root)).is_err());
        assert!(!install(&d, &src, Some(&root.join("otra"))).unwrap().activo);

        // Inactivo: no se sirve nada.
        assert!(file(&d, "/uno/index.html").is_none());
        assert!(set(&d, "uno", true, vec![]).is_err());
        set(&d, "uno", true, vec!["nota.leer".into()]).unwrap();
        assert_eq!(file(&d, "/uno/index.html").unwrap().1, b"<p>hola</p>");
        assert!(file(&d, "/uno/nuedu-sdk.js").is_some());

        for hostile in [
            "/uno/../../secreto",
            "/uno/%2e%2e/%2e%2e/secreto",
            "/uno/%2Fetc/passwd",
            "/uno//etc/passwd",
            "/uno/..%5c..%5csecreto",
            "/uno/c:/x",
            "/%2e%2e/secreto",
            "/otro/index.html",
            "/uno",
        ] {
            assert!(file(&d, hostile).is_none(), "{hostile}");
        }

        data_set(&d, "uno", "{}").unwrap();
        assert_eq!(data_get(&d, "uno").unwrap().as_deref(), Some("{}"));
        assert!(data_set(&d, "uno", &"x".repeat(MAX_DATOS + 1)).is_err());
        assert!(data_set(&d, "../uno", "{}").is_err());

        // Permisos nuevos en disco: se desactiva hasta aceptarlos.
        fs::write(d.code.join("uno/plugin.json"), json("uno", "index.html", r#"["nota.escribir"]"#)).unwrap();
        assert!(!list(&d).unwrap()[0].activo);
        assert!(file(&d, "/uno/index.html").is_none());

        assert!(remove(&d, "..").is_err());
        remove(&d, "uno").unwrap();
        assert!(list(&d).unwrap().is_empty());
        assert!(!d.data.join("uno.json").exists());
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn demasiado_grande() {
        let (root, d) = setup("grande");
        let src = plugin(&root, "src", &json("g", "index.html", "[]"));
        fs::File::create(src.join("big")).unwrap().set_len(MAX_BYTES).unwrap();
        assert!(install(&d, &src, None).is_err());
        assert!(!d.code.join("g").exists() && !d.code.join(".instalando").exists());
        let _ = fs::remove_dir_all(root);
    }

    #[cfg(unix)]
    #[test]
    fn sin_enlaces_simbolicos() {
        let (root, d) = setup("enlaces");
        let src = plugin(&root, "src", &json("e", "index.html", "[]"));
        std::os::unix::fs::symlink("/etc/passwd", src.join("fuga")).unwrap();
        assert!(install(&d, &src, None).is_err());
        fs::remove_file(src.join("fuga")).unwrap();
        fs::remove_file(src.join("plugin.json")).unwrap();
        std::os::unix::fs::symlink("/etc/passwd", src.join("plugin.json")).unwrap();
        assert!(install(&d, &src, None).is_err());
        let _ = fs::remove_dir_all(root);
    }
}
