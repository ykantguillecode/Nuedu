//! Asignaturas y parciales: `.nuedu/subjects.json` y pertenencia de cada nota.
use std::{fs, path::Path};

use serde::{Deserialize, Serialize};

use crate::{
    index::natural_cmp,
    vault::{ATTACHMENTS, Vault, write_atomic},
};

#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(default)]
pub struct Parcial {
    pub id: String,
    pub nombre: String,
    pub fecha: String,
    pub carpeta: Option<String>,
    /// Claves de versiones más nuevas: se conservan al guardar.
    #[serde(flatten)]
    pub otros: serde_json::Map<String, serde_json::Value>,
}

#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(default)]
pub struct Subject {
    pub id: String,
    pub nombre: String,
    pub alias: Vec<String>,
    pub carpeta: Option<String>,
    pub color: String,
    pub profesor: String,
    pub creditos: String,
    pub cuatrimestre: String,
    pub descripcion: String,
    pub parciales: Vec<Parcial>,
    /// Claves de versiones más nuevas: se conservan al guardar.
    #[serde(flatten)]
    pub otros: serde_json::Map<String, serde_json::Value>,
}

/// Lee subjects.json; si no existe, deriva de las carpetas sin escribir nada.
pub fn load(v: &Vault) -> Result<Vec<Subject>, String> {
    match fs::read_to_string(v.root.join(".nuedu/subjects.json")) {
        Ok(s) => serde_json::from_str(&s).map_err(|e| format!("subjects.json no válido: {e}")),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(derive(v)),
        Err(e) => Err(e.to_string()),
    }
}

fn write(v: &Vault, subjects: &[Subject]) -> Result<(), String> {
    let dir = v.root.join(".nuedu");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let json = serde_json::to_string_pretty(subjects).map_err(|e| e.to_string())?;
    write_atomic(&dir.join("subjects.json"), json.as_bytes()).map_err(|e| e.to_string())
}

/// Guarda y devuelve lo escrito; si cambia un nombre, el anterior pasa a `alias`.
/// `base` es la lista que leyó quien guarda: si el fichero ya no coincide, no se pisa.
/// Falla si el fichero actual está corrupto.
pub fn save(v: &Vault, mut subjects: Vec<Subject>, base: &[Subject]) -> Result<Vec<Subject>, String> {
    let old = load(v)?;
    let json = |s: &[Subject]| serde_json::to_value(s).map_err(|e| e.to_string());
    // Sin fichero no hay nada ajeno que pisar (y crear una carpeta cambia lo derivado).
    if v.root.join(".nuedu/subjects.json").exists() && json(&old)? != json(base)? {
        return Err("Las asignaturas cambiaron fuera de Nuedu; revisa y repite el cambio".into());
    }
    for s in &mut subjects {
        if let Some(o) = old.iter().find(|o| o.id == s.id)
            && !o.nombre.is_empty() && !eq(&o.nombre, &s.nombre) && !s.alias.iter().any(|a| eq(a, &o.nombre)) {
                s.alias.push(o.nombre.clone());
            }
        let nombre = s.nombre.clone();
        s.alias.retain(|a| !eq(a, &nombre));
    }
    write(v, &subjects)?;
    Ok(subjects)
}

/// Fija en subjects.json lo derivado: tras mover una carpeta ya no se derivaría igual.
pub fn persist(v: &Vault) -> Result<(), String> {
    if v.root.join(".nuedu/subjects.json").exists() {
        return Ok(());
    }
    write(v, &derive(v))
}

/// Actualiza `carpeta` tras renombrar o mover una carpeta (rutas relativas).
pub fn folder_moved(v: &Vault, from: &str, to: &str) -> Result<(), String> {
    if !v.root.join(".nuedu/subjects.json").exists() {
        return Ok(());
    }
    let mut subjects = load(v)?;
    let mut changed = false;
    let mut remap = |c: &mut Option<String>| {
        if let Some(path) = c.as_mut().filter(|p| inside(p, from)) {
            *path = format!("{to}{}", &path[from.len()..]);
            changed = true;
        }
    };
    for s in &mut subjects {
        remap(&mut s.carpeta);
        s.parciales.iter_mut().for_each(|p| remap(&mut p.carpeta));
    }
    if changed { write(v, &subjects) } else { Ok(()) }
}

fn eq(a: &str, b: &str) -> bool {
    a.trim().to_lowercase() == b.trim().to_lowercase()
}

fn inside(path: &str, dir: &str) -> bool {
    !dir.is_empty() && path.strip_prefix(dir).is_some_and(|r| r.is_empty() || r.starts_with('/'))
}

/// (asignatura, parcial) de una ruta: manda el frontmatter y, si falta, la carpeta.
pub fn assign<'a>(
    subjects: &'a [Subject],
    rel: &str,
    asignatura: Option<&str>,
    parcial: Option<&str>,
) -> (Option<&'a str>, Option<&'a str>) {
    // La carpeta más profunda gana.
    let by_folder = subjects
        .iter()
        .filter(|s| s.carpeta.as_deref().is_some_and(|c| inside(rel, c)))
        .max_by_key(|s| s.carpeta.as_deref().map_or(0, str::len));
    let subject = match asignatura {
        Some(a) if eq(a, "ninguna") => None,
        Some(a) => subjects
            .iter()
            .find(|s| eq(&s.nombre, a))
            .or_else(|| subjects.iter().find(|s| s.alias.iter().any(|x| eq(x, a)))),
        None => by_folder,
    };
    let Some(s) = subject else { return (None, None) };
    let p = match parcial {
        Some(name) => s.parciales.iter().find(|p| eq(&p.nombre, name)),
        None if by_folder.is_some_and(|f| f.id != s.id) => None,
        None => s
            .parciales
            .iter()
            .filter(|p| p.carpeta.as_deref().is_some_and(|c| inside(rel, c)))
            .max_by_key(|p| p.carpeta.as_deref().map_or(0, str::len)),
    };
    (Some(&s.id), p.map(|p| p.id.as_str()))
}

/// subject.json antiguo de cada carpeta.
#[derive(Deserialize, Default)]
#[serde(default)]
struct Legacy {
    profesor: String,
    creditos: String,
    cuatrimestre: String,
    color: String,
    descripcion: String,
    examenes: std::collections::BTreeMap<String, String>,
}

fn subdirs(dir: &Path) -> Vec<String> {
    let mut names: Vec<String> = fs::read_dir(dir)
        .into_iter()
        .flatten()
        .filter_map(Result::ok)
        .filter(|e| e.file_type().is_ok_and(|t| t.is_dir()))
        .map(|e| e.file_name().to_string_lossy().into_owned())
        .filter(|n| !n.starts_with('.') && n != ATTACHMENTS)
        .collect();
    names.sort_by(|a, b| natural_cmp(a, b));
    names
}

// Los ids derivados son la ruta relativa: estables entre lecturas sin guardar nada.
fn derive(v: &Vault) -> Vec<Subject> {
    subdirs(&v.root)
        .into_iter()
        .map(|nombre| {
            let dir = v.root.join(&nombre);
            let legacy: Legacy = [".nuedu", ".orbitrs", ".rsmd"]
                .iter()
                .find_map(|m| fs::read_to_string(dir.join(m).join("subject.json")).ok())
                .and_then(|s| serde_json::from_str(&s).ok())
                .unwrap_or_default();
            let mut examenes = legacy.examenes;
            let mut parciales: Vec<Parcial> = subdirs(&dir)
                .into_iter()
                .map(|p| {
                    let rel = format!("{nombre}/{p}");
                    let fecha = examenes.remove(&p).unwrap_or_default();
                    Parcial { id: rel.clone(), nombre: p, fecha, carpeta: Some(rel), ..Default::default() }
                })
                .collect();
            // Exámenes sin carpeta: no se pierden.
            parciales.extend(examenes.into_iter().map(|(p, fecha)| Parcial {
                id: format!("{nombre}/{p}"),
                nombre: p,
                fecha,
                carpeta: None,
                ..Default::default()
            }));
            Subject {
                id: nombre.clone(),
                carpeta: Some(nombre.clone()),
                nombre,
                color: if legacy.color.is_empty() { "#0078d4".into() } else { legacy.color },
                profesor: legacy.profesor,
                creditos: legacy.creditos,
                cuatrimestre: legacy.cuatrimestre,
                descripcion: legacy.descripcion,
                alias: vec![],
                parciales,
                otros: Default::default(),
            }
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testutil::Tmp;

    fn vault(t: &Tmp) -> Vault {
        Vault::open(t.path().to_str().unwrap()).unwrap()
    }

    #[test]
    fn migracion_desde_carpetas() {
        let t = Tmp::new();
        t.file("Bio/P1/n.md", "");
        t.file("Bio/.nuedu/subject.json", r##"{"profesor":"Ana","color":"#f00","examenes":{"P1":"2027-01-10","Final":"2027-06-01"}}"##);
        let s = load(&vault(&t)).unwrap();
        assert_eq!((s[0].nombre.as_str(), s[0].profesor.as_str()), ("Bio", "Ana"));
        assert_eq!(s[0].parciales[0].fecha, "2027-01-10");
        assert_eq!(s[0].parciales[1].nombre, "Final");
        assert!(!t.path().join(".nuedu/subjects.json").exists(), "derivar no escribe");
    }

    #[test]
    fn prioridad_frontmatter_sobre_carpeta() {
        let t = Tmp::new();
        t.file("Bio/P1/n.md", "");
        t.file("Mates/n.md", "");
        let s = load(&vault(&t)).unwrap();
        assert_eq!(assign(&s, "Bio/P1/n.md", None, None), (Some("Bio"), Some("Bio/P1")));
        assert_eq!(assign(&s, "Bio/P1/n.md", Some("bio"), None), (Some("Bio"), Some("Bio/P1")));
        assert_eq!(assign(&s, "Bio/P1/n.md", Some("Mates"), None), (Some("Mates"), None));
        assert_eq!(assign(&s, "Bio/P1/n.md", Some("ninguna"), None), (None, None));
        assert_eq!(assign(&s, "suelta.md", Some("Bio"), Some("P1")), (Some("Bio"), Some("Bio/P1")));
        assert_eq!(assign(&s, "Biologia/n.md", None, None), (None, None));
    }

    #[test]
    fn mover_carpeta_sin_json_conserva_nombres() {
        let t = Tmp::new();
        t.file("Bio/P1/n.md", "");
        let v = vault(&t);
        v.rename_entry("Bio", "Ciencias").unwrap();
        let s = load(&v).unwrap();
        assert_eq!(assign(&s, "Ciencias/P1/n.md", Some("Bio"), Some("P1")), (Some("Bio"), Some("Bio/P1")));
        assert_eq!(s[0].carpeta.as_deref(), Some("Ciencias"));
        assert_eq!(s[0].parciales[0].carpeta.as_deref(), Some("Ciencias/P1"));
    }

    #[test]
    fn no_pisa_cambios_externos_ni_claves_nuevas() {
        let t = Tmp::new();
        t.file("Bio/n.md", "");
        let f = t.file(".nuedu/subjects.json", r#"[{"id":"a","nombre":"A","nuevo":1,"parciales":[{"id":"p","x":2}]}]"#);
        let v = vault(&t);
        let base = load(&v).unwrap();
        let saved = save(&v, base.clone(), &base).unwrap();
        let json = fs::read_to_string(&f).unwrap();
        assert!(json.contains(r#""nuevo": 1"#) && json.contains(r#""x": 2"#));
        t.file(".nuedu/subjects.json", r#"[{"id":"a","nombre":"A"},{"id":"b","nombre":"B"}]"#);
        assert!(save(&v, saved.clone(), &saved).is_err());
        assert_eq!(load(&v).unwrap().len(), 2);
    }

    #[test]
    fn alias_carpetas_y_corrupto() {
        let t = Tmp::new();
        t.file("Bio/P1/n.md", "");
        let v = vault(&t);
        let mut s = load(&v).unwrap();
        s[0].nombre = "Biología".into();
        save(&v, s, &[]).unwrap();
        let s = load(&v).unwrap();
        assert_eq!(s[0].alias, ["Bio"]);
        assert_eq!(assign(&s, "x.md", Some("Bio"), None).0, Some("Bio"));

        v.rename_entry("Bio", "Ciencias").unwrap();
        let s = load(&v).unwrap();
        assert_eq!(s[0].carpeta.as_deref(), Some("Ciencias"));
        assert_eq!(s[0].parciales[0].carpeta.as_deref(), Some("Ciencias/P1"));

        let f = t.file(".nuedu/subjects.json", "{roto");
        assert!(load(&v).is_err());
        assert!(save(&v, vec![], &[]).is_err());
        assert_eq!(fs::read_to_string(f).unwrap(), "{roto");
    }
}
