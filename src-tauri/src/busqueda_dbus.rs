//! Proveedor de búsqueda por D-Bus (KRunner y GNOME). Lo arranca D-Bus con
//! `--servicio-busqueda`, sin ventana: busca en la última bóveda abierta.
use std::{
    collections::HashMap,
    env, fs,
    path::{Path, PathBuf},
    process::{Child, Command},
    sync::{Arc, Mutex},
    thread,
    time::{Duration, Instant},
};

use nuedu_core::{
    index::{self, SearchResult},
    vault::{Vault, ui_path},
};
use zbus::{blocking::connection, interface, zvariant::Value};

use crate::integracion;

pub(crate) const BUS: &str = "com.guille.nuedu.Buscador";
/// El `identifier` de `tauri.conf.json`: nombra la carpeta de la sesión.
const APP: &str = "com.guille.nuedu";
const MAXIMO: usize = 8;
const ESPERA: Duration = Duration::from_secs(60);

struct Estado {
    ultima: Instant,
    /// Aplicaciones lanzadas desde aquí.
    hijos: Vec<Child>,
}

#[derive(Clone)]
struct Servicio(Arc<Mutex<Estado>>);

fn boveda() -> Option<Vault> {
    let config = env::var_os("XDG_CONFIG_HOME")
        .map(PathBuf::from)
        .filter(|p| p.is_absolute())
        .or_else(|| env::var_os("HOME").map(|h| PathBuf::from(h).join(".config")))?;
    let sesion = fs::read_to_string(config.join(APP).join("session.json")).ok()?;
    let sesion: serde_json::Value = serde_json::from_str(&sesion).ok()?;
    Vault::open(sesion.get("last_vault")?.as_str()?).ok()
}

/// Un identificador es la ruta de algo de la bóveda: cualquiera en el bus puede mandar otra cosa.
fn abrible(v: &Vault, id: &str) -> bool {
    Path::new(id).is_absolute() && v.resolve(id).is_ok_and(|p| p != v.root && p.is_file())
}

impl Servicio {
    fn buscar(&self, consulta: &str) -> Vec<SearchResult> {
        self.0.lock().unwrap().ultima = Instant::now();
        if consulta.trim().chars().count() < 3 {
            return Vec::new();
        }
        let mut r = boveda().and_then(|v| index::search(&v, consulta).ok()).unwrap_or_default();
        r.truncate(MAXIMO);
        r
    }

    /// La instancia única hace llegar la ruta a la app si ya está abierta.
    fn lanzar(&self, ruta: Option<&str>) {
        let mut estado = self.0.lock().unwrap();
        estado.ultima = Instant::now();
        let Ok(exe) = integracion::exe() else { return };
        if let Ok(hijo) = Command::new(exe).args(ruta).spawn() {
            estado.hijos.push(hijo);
        }
    }

    fn abrir(&self, id: &str) {
        if boveda().is_some_and(|v| abrible(&v, id)) {
            self.lanzar(Some(id));
        }
    }

    /// Con una app lanzada viva no se sale: systemd la mataría al terminar el servicio.
    fn ocioso(&self) -> bool {
        let mut estado = self.0.lock().unwrap();
        estado.hijos.retain_mut(|h| matches!(h.try_wait(), Ok(None)));
        estado.hijos.is_empty() && estado.ultima.elapsed() >= ESPERA
    }
}

/// Carpeta de la nota dentro de la bóveda.
fn carpeta(v: &Vault, ruta: &str) -> String {
    Path::new(ruta).parent().map(|p| ui_path(p.strip_prefix(&v.root).unwrap_or(p))).unwrap_or_default()
}

type Coincidencia = (String, String, String, i32, f64, HashMap<String, Value<'static>>);

struct KRunner(Servicio);

#[interface(name = "org.kde.krunner1")]
impl KRunner {
    fn actions(&self) -> Vec<(String, String, String)> {
        Vec::new()
    }

    #[zbus(name = "Match")]
    fn coincidencias(&self, query: &str) -> Vec<Coincidencia> {
        let Some(v) = boveda() else { return Vec::new() };
        self.0
            .buscar(query)
            .into_iter()
            .map(|r| {
                let detalle = if r.excerpt.is_empty() { carpeta(&v, &r.path) } else { r.excerpt };
                let props = HashMap::from([("subtext".to_string(), Value::from(detalle))]);
                // Categoría y relevancia: el título pesa más que el contenido.
                let (tipo, peso) = if r.en_titulo { (70, 0.8) } else { (50, 0.5) };
                (r.path, r.name, "text-markdown".into(), tipo, peso, props)
            })
            .collect()
    }

    fn run(&self, match_id: &str, _action_id: &str) {
        self.0.abrir(match_id);
    }
}

struct Gnome(Servicio);

#[interface(name = "org.gnome.Shell.SearchProvider2")]
impl Gnome {
    fn get_initial_result_set(&self, terms: Vec<String>) -> Vec<String> {
        self.0.buscar(&terms.join(" ")).into_iter().map(|r| r.path).collect()
    }

    fn get_subsearch_result_set(&self, _previous: Vec<String>, terms: Vec<String>) -> Vec<String> {
        self.get_initial_result_set(terms)
    }

    fn get_result_metas(&self, ids: Vec<String>) -> Vec<HashMap<String, Value<'static>>> {
        let Some(v) = boveda() else { return Vec::new() };
        ids.into_iter()
            .filter(|id| abrible(&v, id))
            .map(|id| {
                let nombre = Path::new(&id).file_stem().unwrap_or_default().to_string_lossy().into_owned();
                HashMap::from([
                    ("description".to_string(), Value::from(carpeta(&v, &id))),
                    ("name".to_string(), Value::from(nombre)),
                    ("gicon".to_string(), Value::from("text-markdown")),
                    ("id".to_string(), Value::from(id)),
                ])
            })
            .collect()
    }

    fn activate_result(&self, id: &str, _terms: Vec<String>, _timestamp: u32) {
        self.0.abrir(id);
    }

    fn launch_search(&self, _terms: Vec<String>, _timestamp: u32) {
        self.0.lanzar(None);
    }
}

fn servir() -> zbus::Result<()> {
    let servicio = Servicio(Arc::new(Mutex::new(Estado { ultima: Instant::now(), hijos: Vec::new() })));
    let conexion = connection::Builder::session()?
        .serve_at("/krunner", KRunner(servicio.clone()))?
        .serve_at("/gnome", Gnome(servicio.clone()))?
        .name(BUS)?
        .build()?;
    while !servicio.ocioso() {
        thread::sleep(Duration::from_secs(1));
        // Sin bus (fin de sesión) no queda nada que atender.
        conexion.call_method(Some("org.freedesktop.DBus"), "/org/freedesktop/DBus", Some("org.freedesktop.DBus"), "GetId", &())?;
    }
    Ok(())
}

/// `true` si el proceso arrancó como servicio de búsqueda y ya terminó: no abrir la app.
pub(crate) fn atender() -> bool {
    if env::args_os().nth(1).is_none_or(|a| a != "--servicio-busqueda") {
        return false;
    }
    if let Err(e) = servir() {
        eprintln!("Buscador de Nuedu: {e}");
    }
    true
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn solo_abre_archivos_de_la_boveda() {
        let dir = env::temp_dir().join(format!("nuedu-buscador-{}", std::process::id()));
        fs::create_dir_all(dir.join(".nuedu")).unwrap();
        fs::write(dir.join("a.md"), "").unwrap();
        fs::write(dir.join(".nuedu/b"), "").unwrap();
        let v = Vault::open(dir.to_str().unwrap()).unwrap();
        assert!(abrible(&v, &ui_path(&v.root.join("a.md"))));
        for id in ["a.md", "--ocr", "nuedu://abrir?ruta=a.md", "/etc/passwd", &ui_path(&v.root), &ui_path(&v.root.join("../x"))] {
            assert!(!abrible(&v, id), "{id}");
        }
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn coincide_con_lo_empaquetado() {
        assert!(include_str!("../tauri.conf.json").contains(&format!("\"identifier\": \"{APP}\"")));
        for f in [
            include_str!("../../packaging/linux/com.guille.nuedu.search-provider.ini"),
            include_str!("../../packaging/linux/com.guille.nuedu.Buscador.service"),
        ] {
            assert!(f.contains(&format!("={BUS}\n")), "{f}");
        }
    }
}
