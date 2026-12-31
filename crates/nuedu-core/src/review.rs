//! Repaso espaciado (SM-2) y su progreso en `.nuedu/repaso.json`.
use std::{collections::BTreeMap, fs, sync::Mutex};

use serde::{Deserialize, Serialize, de::DeserializeOwned};

use crate::{
    cards::{self, Tarjeta},
    index::Node,
    vault::{Vault, has_ext, write_atomic},
};

#[derive(Serialize, Deserialize, Clone)]
#[serde(tag = "tipo", rename_all = "lowercase")]
pub enum Ambito {
    Boveda,
    Asignatura { id: String },
    Parcial { asignatura: String, id: String },
    Nota { path: String },
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Estado {
    pub facilidad: f32,
    pub intervalo: u32,
    pub repeticiones: u32,
    pub lapsos: u32,
    /// Día local desde 1970.
    pub vence: i64,
    pub suspendida: bool,
}

const NUEVO: Estado = Estado { facilidad: 2.5, intervalo: 0, repeticiones: 0, lapsos: 0, vence: 0, suspendida: false };

#[derive(Serialize, Deserialize, Clone, Copy)]
pub enum Calificacion { Otra, Dificil, Bien, Facil }

#[derive(Serialize, Deserialize, Clone)]
pub struct Cola {
    pub tarjetas: Vec<Tarjeta>,
    pub pendientes: usize,
    pub nuevas: usize,
    pub total: usize,
}

pub fn siguiente(e: Option<&Estado>, c: Calificacion, hoy: i64) -> Estado {
    let mut n = e.cloned().unwrap_or(NUEVO);
    let i = f64::from(n.intervalo);
    let f = f64::from(n.facilidad);
    let (intervalo, facilidad) = match c {
        Calificacion::Otra => (0.0, f - 0.20),
        Calificacion::Dificil => ((i * 1.2).round().max(1.0), f - 0.15),
        Calificacion::Bien => (match n.repeticiones { 0 => 1.0, 1 => 6.0, _ => (i * f).round() }, f),
        Calificacion::Facil => (if n.repeticiones == 0 { 4.0 } else { (i * f * 1.3).round() }, f + 0.15),
    };
    if matches!(c, Calificacion::Otra) {
        n.repeticiones = 0;
        n.lapsos = n.lapsos.saturating_add(1);
    } else {
        n.repeticiones = n.repeticiones.saturating_add(1);
    }
    n.intervalo = intervalo.min(365.0) as u32;
    n.facilidad = facilidad.max(1.3) as f32;
    n.vence = hoy.saturating_add(i64::from(n.intervalo));
    n
}

#[derive(Serialize, Deserialize)]
struct Fichero {
    version: u32,
    tarjetas: BTreeMap<String, Estado>,
}

/// Lee `.nuedu/<name>`; `None` si no existe. Un fichero ilegible o de otra versión no se toca.
pub(crate) fn leer_json<T: DeserializeOwned>(v: &Vault, name: &str, error: &str) -> Result<Option<T>, String> {
    let text = match fs::read_to_string(v.root.join(".nuedu").join(name)) {
        Ok(text) => text,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(e) => return Err(e.to_string()),
    };
    let value: serde_json::Value = serde_json::from_str(&text).map_err(|_| error.to_string())?;
    if value["version"] != 1 {
        return Err(error.into());
    }
    serde_json::from_value(value).map(Some).map_err(|_| error.to_string())
}

pub(crate) fn escribir_json(v: &Vault, name: &str, value: &impl Serialize) -> Result<(), String> {
    let dir = v.root.join(".nuedu");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let json = serde_json::to_string_pretty(value).map_err(|e| e.to_string())?;
    write_atomic(&dir.join(name), json.as_bytes()).map_err(|e| e.to_string())
}

fn cargar(v: &Vault) -> Result<Fichero, String> {
    let f = leer_json(v, "repaso.json", "repaso.json no válido; no se sobrescribe")?;
    Ok(f.unwrap_or_else(|| Fichero { version: 1, tarjetas: BTreeMap::new() }))
}

/// Serializa las lecturas-modificaciones de repaso.json.
static CERROJO: Mutex<()> = Mutex::new(());

fn modificar<T>(v: &Vault, f: impl FnOnce(&mut BTreeMap<String, Estado>) -> T) -> Result<T, String> {
    let _guard = CERROJO.lock().unwrap_or_else(|e| e.into_inner());
    let mut file = cargar(v)?;
    let out = f(&mut file.tarjetas);
    escribir_json(v, "repaso.json", &file)?;
    Ok(out)
}

pub fn calificar(v: &Vault, id: &str, c: Calificacion, hoy: i64) -> Result<Estado, String> {
    modificar(v, |t| {
        let e = siguiente(t.get(id), c, hoy);
        t.insert(id.into(), e.clone());
        e
    })
}

pub fn suspender(v: &Vault, id: &str, suspendida: bool) -> Result<(), String> {
    modificar(v, |t| {
        let e = t.entry(id.into()).or_insert(NUEVO);
        e.suspendida = suspendida;
        // Sin calificar ni suspendida: vuelve a ser nueva.
        if !suspendida && e.repeticiones == 0 && e.lapsos == 0 {
            t.remove(id);
        }
    })
}

/// Rutas de las notas de un ámbito, según el árbol (que ya asigna asignatura y parcial).
pub fn notas(tree: &[Node], a: &Ambito) -> Vec<String> {
    fn walk(nodes: &[Node], a: &Ambito, out: &mut Vec<String>) {
        for n in nodes {
            if n.is_dir {
                walk(&n.children, a, out);
                continue;
            }
            let dentro = match a {
                Ambito::Boveda => true,
                Ambito::Asignatura { id } => n.subject.as_ref() == Some(id),
                Ambito::Parcial { asignatura, id } => n.subject.as_ref() == Some(asignatura) && n.parcial.as_ref() == Some(id),
                Ambito::Nota { path } => &n.path == path,
            };
            if dentro && has_ext(n.name.as_ref(), "md") {
                out.push(n.path.clone());
            }
        }
    }
    let mut out = Vec::new();
    walk(tree, a, &mut out);
    out
}

/// Tarjetas de las notas, sin repetir id. Una nota ilegible se salta.
pub fn tarjetas(v: &Vault, notas: &[String]) -> Vec<Tarjeta> {
    let mut vistas = std::collections::HashSet::new();
    notas
        .iter()
        .filter_map(|p| Some(cards::extraer(&v.read_note(p).ok()?, p)))
        .flatten()
        .filter(|t| vistas.insert(t.id.clone()))
        .collect()
}

/// Primero las vencidas (más atrasadas antes) y luego hasta `nuevas` sin estudiar.
// shortcut: el tope de nuevas es por sesión, no por día; si molesta, guardar la fecha de alta.
pub fn cola(v: &Vault, todas: Vec<Tarjeta>, hoy: i64, nuevas: usize) -> Result<Cola, String> {
    let estados = cargar(v)?.tarjetas;
    let mut vencidas = Vec::new();
    let mut sin_ver = Vec::new();
    let mut total = 0;
    for t in todas {
        match estados.get(&t.id) {
            Some(e) if e.suspendida => continue,
            Some(e) if e.vence <= hoy => vencidas.push((e.vence, t)),
            Some(_) => {}
            None => sin_ver.push(t),
        }
        total += 1;
    }
    vencidas.sort_by_key(|(vence, _)| *vence);
    sin_ver.truncate(nuevas);
    let (pendientes, nuevas) = (vencidas.len(), sin_ver.len());
    let tarjetas = vencidas.into_iter().map(|(_, t)| t).chain(sin_ver).collect();
    Ok(Cola { tarjetas, pendientes, nuevas, total })
}

#[cfg(test)]
mod tests {
    use super::{Calificacion::*, *};
    use crate::{index::Index, testutil::Tmp};

    fn vault(t: &Tmp) -> Vault {
        Vault::open(t.path().to_str().unwrap()).unwrap()
    }

    #[test]
    fn sm2() {
        let paso = |e: Option<&Estado>, c| siguiente(e, c, 100);
        let a = paso(None, Bien);
        assert_eq!((a.intervalo, a.vence, a.facilidad), (1, 101, 2.5));
        let b = paso(Some(&a), Bien);
        assert_eq!(b.intervalo, 6);
        let c = paso(Some(&b), Bien);
        assert_eq!(c.intervalo, 15);
        let d = paso(Some(&c), Dificil);
        assert_eq!(d.intervalo, 18);
        assert!((d.facilidad - 2.35).abs() < 1e-5);
        let o = paso(Some(&d), Otra);
        assert_eq!((o.intervalo, o.vence, o.repeticiones, o.lapsos), (0, 100, 0, 1));
        assert!((o.facilidad - 2.15).abs() < 1e-5);
        assert_eq!(paso(None, Facil).intervalo, 4);
        assert_eq!(paso(None, Dificil).intervalo, 1);
        assert_eq!(paso(Some(&a), Facil).intervalo, 3);
        let tope = Estado { intervalo: 300, repeticiones: 5, facilidad: 1.3, ..NUEVO };
        assert_eq!(paso(Some(&tope), Facil).intervalo, 365);
        assert_eq!(paso(Some(&tope), Otra).facilidad, 1.3);
    }

    #[test]
    fn cola_por_ambito_y_suspender() {
        let t = Tmp::new();
        t.file("Bio/a.md", "uno :: 1\ndos :: 2\ntres :: 3");
        t.file("Mates/b.md", "cuatro :: 4");
        t.file("Mates/c.txt", "no :: md");
        let v = vault(&t);
        let tree = Index::default().tree(&v).unwrap();
        let bio = notas(&tree, &Ambito::Asignatura { id: "Bio".into() });
        assert_eq!(bio.len(), 1);
        assert_eq!(notas(&tree, &Ambito::Boveda).len(), 2);
        assert_eq!(notas(&tree, &Ambito::Nota { path: bio[0].clone() }), bio);
        let todas = tarjetas(&v, &bio);

        let c = cola(&v, todas.clone(), 10, 2).unwrap();
        assert_eq!((c.tarjetas.len(), c.pendientes, c.nuevas, c.total), (2, 0, 2, 3));
        assert!(!t.path().join(".nuedu/repaso.json").exists(), "leer no escribe");

        calificar(&v, &todas[0].id, Bien, 10).unwrap();
        suspender(&v, &todas[1].id, true).unwrap();
        let c = cola(&v, todas.clone(), 10, 9).unwrap();
        assert_eq!((c.pendientes, c.nuevas, c.total), (0, 1, 2));
        let c = cola(&v, todas.clone(), 11, 9).unwrap();
        assert_eq!(c.tarjetas[0].pregunta, "uno");

        suspender(&v, &todas[1].id, false).unwrap();
        assert_eq!(cola(&v, todas, 10, 9).unwrap().nuevas, 2);
    }

    #[test]
    fn json_corrupto_no_se_pisa() {
        let t = Tmp::new();
        let v = vault(&t);
        for roto in ["{roto", r#"{"version":2,"tarjetas":{}}"#] {
            let f = t.file(".nuedu/repaso.json", roto);
            assert!(calificar(&v, "x", Bien, 1).is_err());
            assert!(suspender(&v, "x", true).is_err());
            assert!(cola(&v, vec![], 1, 1).is_err());
            assert_eq!(fs::read_to_string(f).unwrap(), roto);
        }
    }
}
