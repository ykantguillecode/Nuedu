//! Árbol de la bóveda, búsqueda y caché de metadatos.
use std::{
    cmp::Ordering,
    collections::HashMap,
    fs,
    io::{BufRead, BufReader},
    path::{Path, PathBuf},
    time::SystemTime,
};

use serde::Serialize;

use crate::{
    frontmatter,
    subjects::{self, Subject},
    vault::{Vault, has_ext, ui_path},
};

#[derive(Serialize)]
pub struct Node {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub modified: u64,
    pub icon: Option<String>,
    pub children: Vec<Node>,
    pub tags: Vec<String>,
    pub subject: Option<String>,
    pub parcial: Option<String>,
}

#[derive(Serialize)]
pub struct SearchResult {
    pub path: String,
    pub name: String,
    pub is_dir: bool,
    pub excerpt: String,
    pub tags: Vec<String>,
    /// El nombre contiene la búsqueda: va antes que las coincidencias de contenido.
    #[serde(skip)]
    pub en_titulo: bool,
}

#[derive(Clone, Default)]
struct Meta {
    tags: Vec<String>,
    icon: Option<String>,
    asignatura: Option<String>,
    parcial: Option<String>,
}

/// Metadatos por ruta, válidos mientras no cambien fecha ni tamaño.
#[derive(Default)]
pub struct Index {
    cache: HashMap<PathBuf, ((SystemTime, u64), Meta)>,
}

// Solo lee hasta el cierre del frontmatter.
fn read_meta(path: &Path) -> Meta {
    let Ok(file) = fs::File::open(path) else { return Meta::default() };
    let mut head = String::new();
    let mut reader = BufReader::new(file);
    let mut first = true;
    loop {
        let start = head.len();
        if !matches!(reader.read_line(&mut head), Ok(n) if n > 0) {
            break;
        }
        let line = head[start..].trim_end();
        if first && line != "---" || !first && line == "---" {
            break;
        }
        first = false;
    }
    Meta {
        tags: frontmatter::tags(&head),
        icon: frontmatter::get(&head, "icono"),
        asignatura: frontmatter::get(&head, "asignatura"),
        parcial: frontmatter::get(&head, "parcial"),
    }
}

fn dir_icon(p: &Path) -> Option<String> {
    let s = [".nuedu", ".orbitrs", ".rsmd"]
        .iter()
        .find_map(|m| fs::read_to_string(p.join(m).join("icon.txt")).ok())?;
    Some(s.trim().to_string()).filter(|s| !s.is_empty())
}

/// Entradas visibles como (nombre, ruta, es_carpeta, entrada). Los enlaces simbólicos se omiten.
fn entries(dir: &Path) -> std::io::Result<Vec<(String, PathBuf, bool, fs::DirEntry)>> {
    Ok(fs::read_dir(dir)?
        .filter_map(Result::ok)
        .filter_map(|e| {
            let name = e.file_name().to_string_lossy().into_owned();
            let kind = e.file_type().ok()?;
            let path = e.path();
            let visible = !name.starts_with('.') && (kind.is_dir() || kind.is_file());
            visible.then(|| (name, path, kind.is_dir(), e))
        })
        .collect())
}

impl Index {
    pub fn tree(&mut self, v: &Vault) -> Result<Vec<Node>, String> {
        // Con subjects.json corrupto el árbol sigue; el error lo da `subjects_get`.
        let subjects = subjects::load(v).unwrap_or_default();
        let mut old = std::mem::take(&mut self.cache);
        self.build(v, &v.root, &subjects, &mut old).map_err(|e| e.to_string())
    }

    fn build(
        &mut self,
        v: &Vault,
        dir: &Path,
        subjects: &[Subject],
        old: &mut HashMap<PathBuf, ((SystemTime, u64), Meta)>,
    ) -> std::io::Result<Vec<Node>> {
        let mut out = Vec::new();
        for (name, path, is_dir, entry) in entries(dir)? {
            let Ok(stat) = entry.metadata() else { continue };
            let mtime = stat.modified().unwrap_or(SystemTime::UNIX_EPOCH);
            let (children, meta) = if is_dir {
                // Una subcarpeta ilegible no aborta el árbol.
                let children = self.build(v, &path, subjects, old).unwrap_or_default();
                (children, Meta { icon: dir_icon(&path), ..Meta::default() })
            } else if !has_ext(&path, "md") {
                (vec![], Meta::default())
            } else {
                let key = (mtime, stat.len());
                let meta = match old.remove(&path) {
                    Some((k, m)) if k == key => m,
                    _ => read_meta(&path),
                };
                self.cache.insert(path.clone(), (key, meta.clone()));
                (vec![], meta)
            };
            let (subject, parcial) =
                subjects::assign(subjects, &v.rel(&path), meta.asignatura.as_deref(), meta.parcial.as_deref());
            out.push(Node {
                subject: subject.map(String::from),
                parcial: parcial.map(String::from),
                name,
                path: ui_path(&path),
                is_dir,
                modified: mtime.duration_since(SystemTime::UNIX_EPOCH).map_or(0, |d| d.as_secs()),
                icon: meta.icon,
                tags: meta.tags,
                children,
            });
        }
        out.sort_by(|a, b| b.is_dir.cmp(&a.is_dir).then_with(|| natural_cmp(&a.name, &b.name)));
        Ok(out)
    }
}

/// Letra sin tilde ni diéresis; la eñe se queda.
pub(crate) fn sin_acento(c: char) -> char {
    match c {
        'á' | 'à' | 'ä' | 'â' => 'a',
        'é' | 'è' | 'ë' | 'ê' => 'e',
        'í' | 'ì' | 'ï' | 'î' => 'i',
        'ó' | 'ò' | 'ö' | 'ô' => 'o',
        'ú' | 'ù' | 'ü' | 'û' => 'u',
        c => c,
    }
}

/// Minúsculas y sin acentos, para comparar.
pub fn plegar(s: &str) -> String {
    s.to_lowercase().chars().map(sin_acento).collect()
}

/// Notas visibles como (ruta, fecha, tamaño).
pub fn notas(v: &Vault) -> Vec<(PathBuf, SystemTime, u64)> {
    fn recorrer(dir: &Path, out: &mut Vec<(PathBuf, SystemTime, u64)>) {
        // Una carpeta ilegible se salta.
        for (_, path, is_dir, entry) in entries(dir).unwrap_or_default() {
            if is_dir {
                recorrer(&path, out);
            } else if has_ext(&path, "md")
                && let Ok(stat) = entry.metadata()
            {
                out.push((path, stat.modified().unwrap_or(SystemTime::UNIX_EPOCH), stat.len()));
            }
        }
    }
    let mut out = Vec::new();
    recorrer(&v.root, &mut out);
    out
}

/// Ignora mayúsculas y acentos; primero las coincidencias de título.
pub fn search(v: &Vault, query: &str) -> Result<Vec<SearchResult>, String> {
    let mut results = Vec::new();
    collect(&v.root, &plegar(query.trim()), &mut results).map_err(|e| e.to_string())?;
    results.sort_by(|a, b| b.en_titulo.cmp(&a.en_titulo).then_with(|| natural_cmp(&a.name, &b.name)));
    Ok(results)
}

fn collect(dir: &Path, query: &str, results: &mut Vec<SearchResult>) -> std::io::Result<()> {
    for (name, path, is_dir, _) in entries(dir)? {
        if is_dir {
            let _ = collect(&path, query, results);
            continue;
        }
        // Solo se busca dentro de las notas; de lo demás, en el nombre.
        let is_note = has_ext(&path, "md");
        let content = if is_note { fs::read_to_string(&path).unwrap_or_default() } else { String::new() };
        let line = if query.is_empty() {
            None
        } else {
            content.lines().find(|l| plegar(l).contains(query))
        };
        let en_titulo = plegar(&name).contains(query);
        if !query.is_empty() && line.is_none() && !en_titulo {
            continue;
        }
        let excerpt = line
            .map(|l| {
                let l = l.trim();
                match l.char_indices().nth(180) {
                    Some((i, _)) => format!("{}…", &l[..i]),
                    None => l.to_string(),
                }
            })
            .unwrap_or_default();
        results.push(SearchResult {
            name: if is_note { path.file_stem().unwrap_or_default().to_string_lossy().into() } else { name },
            path: ui_path(&path),
            is_dir: false,
            excerpt,
            tags: frontmatter::tags(&content),
            en_titulo,
        });
    }
    Ok(())
}

pub fn natural_cmp(a: &str, b: &str) -> Ordering {
    let (mut ai, mut bi) = (a.chars().peekable(), b.chars().peekable());
    loop {
        match (ai.peek().copied(), bi.peek().copied()) {
            (None, None) => return Ordering::Equal,
            (None, _) => return Ordering::Less,
            (_, None) => return Ordering::Greater,
            (Some(x), Some(y)) if x.is_ascii_digit() && y.is_ascii_digit() => {
                let (mut n1, mut n2) = (0u64, 0u64);
                while let Some(c) = ai.peek().copied().filter(|c| c.is_ascii_digit()) {
                    n1 = n1.saturating_mul(10) + c.to_digit(10).unwrap() as u64;
                    ai.next();
                }
                while let Some(c) = bi.peek().copied().filter(|c| c.is_ascii_digit()) {
                    n2 = n2.saturating_mul(10) + c.to_digit(10).unwrap() as u64;
                    bi.next();
                }
                if n1 != n2 {
                    return n1.cmp(&n2);
                }
            }
            (Some(x), Some(y)) => {
                let (xl, yl) = (x.to_lowercase().next(), y.to_lowercase().next());
                if xl != yl {
                    return xl.cmp(&yl);
                }
                ai.next();
                bi.next();
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testutil::Tmp;

    fn vault(t: &Tmp) -> Vault {
        Vault::open(t.path().to_str().unwrap()).unwrap()
    }

    #[test]
    fn cache_se_invalida_al_cambiar_el_archivo() {
        let t = Tmp::new();
        t.file("Bio/a.MD", "---\netiquetas: [uno]\n---\n");
        let v = vault(&t);
        let mut ix = Index::default();
        let tree = ix.tree(&v).unwrap();
        assert_eq!(tree[0].children[0].tags, ["uno"]);
        assert_eq!(tree[0].children[0].subject.as_deref(), Some("Bio"));
        t.file("Bio/a.MD", "---\netiquetas: [otra]\nasignatura: ninguna\n---\n");
        let tree = ix.tree(&v).unwrap();
        assert_eq!(tree[0].children[0].tags, ["otra"]);
        assert_eq!(tree[0].children[0].subject, None);
        assert_eq!(search(&v, "OTRA").unwrap()[0].name, "a");
    }

    #[test]
    fn arbol_mixto_y_busqueda_solo_dentro_de_notas() {
        let t = Tmp::new();
        t.file("a.md", "clave\n");
        t.file("adjuntos/foto.png", "clave");
        t.file(".oculto.pdf", "");
        let v = vault(&t);
        let tree = Index::default().tree(&v).unwrap();
        assert_eq!(tree.iter().map(|n| &n.name).collect::<Vec<_>>(), ["adjuntos", "a.md"]);
        assert_eq!(tree[0].children[0].name, "foto.png");
        let found = |q| search(&v, q).unwrap().into_iter().map(|r| r.name).collect::<Vec<_>>();
        assert_eq!(found("clave"), ["a"]);
        assert_eq!(found("FOTO"), ["foto.png"]);
    }

    #[test]
    fn busqueda_sin_acentos_y_titulo_primero() {
        let t = Tmp::new();
        t.file("a.md", "La genética mendeliana\n");
        t.file("Genética.md", "");
        t.file("año.md", "");
        let v = vault(&t);
        let found = |q| search(&v, q).unwrap().into_iter().map(|r| r.name).collect::<Vec<_>>();
        assert_eq!(found("GENETICA"), ["Genética", "a"]);
        assert_eq!(found("genétíca"), ["Genética", "a"]);
        assert!(found("ano").is_empty());
    }

    #[cfg(unix)]
    #[test]
    fn omite_symlinks_y_tolera_carpeta_ilegible() {
        use std::os::unix::fs::PermissionsExt;
        let t = Tmp::new();
        t.file("ok.md", "");
        t.file("cerrada/b.md", "");
        std::os::unix::fs::symlink(t.path(), t.path().join("bucle")).unwrap();
        let cerrada = t.path().join("cerrada");
        fs::set_permissions(&cerrada, fs::Permissions::from_mode(0o000)).unwrap();
        let v = vault(&t);
        let tree = Index::default().tree(&v);
        let found = search(&v, "");
        fs::set_permissions(&cerrada, fs::Permissions::from_mode(0o755)).unwrap();
        let names: Vec<_> = tree.unwrap().into_iter().map(|n| n.name).collect();
        assert_eq!(names, ["cerrada", "ok.md"]);
        assert!(found.unwrap().iter().any(|r| r.name == "ok"));
    }
}
