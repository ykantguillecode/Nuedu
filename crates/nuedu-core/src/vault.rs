//! Rutas, CRUD, escritura atómica y adjuntos de una bóveda.
use std::{
    fs,
    io::{self, Write},
    path::{Path, PathBuf},
    sync::atomic::{AtomicUsize, Ordering},
};

use serde::Serialize;

use crate::subjects;

pub const ATTACHMENTS: &str = "adjuntos";
/// Error de `read_note` cuando no hay fichero.
pub const NOT_FOUND: &str = "El archivo no existe";
const IMAGES: [&str; 8] = ["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "avif"];

fn err(e: io::Error) -> String {
    e.to_string()
}

pub fn has_ext(p: &Path, ext: &str) -> bool {
    p.extension().and_then(|e| e.to_str()).is_some_and(|e| e.eq_ignore_ascii_case(ext))
}

/// Escribe en un temporal oculto de la misma carpeta y lo renombra encima.
pub fn write_atomic(path: &Path, content: &[u8]) -> io::Result<()> {
    static N: AtomicUsize = AtomicUsize::new(0);
    // Un enlace simbólico se sigue: se reemplaza el destino, no el enlace.
    let path = if path.is_symlink() { dunce::canonicalize(path)? } else { path.to_path_buf() };
    let name = path.file_name().ok_or(io::ErrorKind::InvalidInput)?.to_string_lossy();
    let tmp = path.with_file_name(format!(
        ".{}-{}.tmp",
        std::process::id(),
        N.fetch_add(1, Ordering::Relaxed)
    ));
    let result = (|| {
        let mut f = fs::File::create_new(&tmp)?;
        f.write_all(content)?;
        if let Ok(meta) = fs::metadata(&path) {
            f.set_permissions(meta.permissions())?;
        }
        f.sync_all()?;
        replace(&tmp, &path)?;
        // Sin esto el rename puede perderse tras un corte de luz.
        #[cfg(unix)]
        if let Some(dir) = path.parent() {
            let _ = fs::File::open(dir).and_then(|d| d.sync_all());
        }
        io::Result::Ok(())
    })();
    if result.is_err() {
        let _ = fs::remove_file(&tmp);
    }
    result.map_err(|e| io::Error::new(e.kind(), format!("No se pudo guardar {name}: {e}")))
}

/// `rename` encima; en Windows reintenta si otro programa tiene el fichero abierto.
fn replace(from: &Path, to: &Path) -> io::Result<()> {
    let mut tries = 0;
    loop {
        match fs::rename(from, to) {
            Err(e) if cfg!(windows) && tries < 3 && matches!(e.raw_os_error(), Some(5 | 32)) => {
                tries += 1;
                std::thread::sleep(std::time::Duration::from_millis(50));
            }
            result => return result,
        }
    }
}

pub fn valid_name(name: &str) -> Result<(), String> {
    let n = name.trim();
    if n.is_empty() || n.starts_with('.') || n.contains('/') || n.contains('\\')
        // Solo en Windows: en Linux hay notas con `:` y sus copias de conflicto deben poder crearse.
        || (cfg!(windows) && n.contains([':', '*', '?', '"', '<', '>', '|']))
    {
        return Err("Nombre no válido".into());
    }
    Ok(())
}

/// Crea `stem.ext` (o `stem (2).ext`, …) sin pisar nada.
fn create_unique(dir: &Path, stem: &str, ext: &str, sep: fn(u32) -> String, content: &[u8]) -> io::Result<PathBuf> {
    let mut i = 1;
    loop {
        let suffix = if i == 1 { String::new() } else { sep(i) };
        let path = dir.join(format!("{stem}{suffix}{ext}"));
        match fs::File::create_new(&path) {
            Ok(mut f) => {
                if let Err(e) = f.write_all(content) {
                    let _ = fs::remove_file(&path);
                    return Err(e);
                }
                return Ok(path);
            }
            Err(e) if e.kind() == io::ErrorKind::AlreadyExists => i += 1,
            Err(e) => return Err(e),
        }
    }
}

pub fn percent_decode(s: &str) -> Result<String, String> {
    let mut out = Vec::with_capacity(s.len());
    let mut bytes = s.bytes();
    while let Some(b) = bytes.next() {
        if b != b'%' {
            out.push(b);
            continue;
        }
        let hex = [bytes.next(), bytes.next()];
        let digit = |h: Option<u8>| h.and_then(|h| (h as char).to_digit(16));
        match (digit(hex[0]), digit(hex[1])) {
            (Some(a), Some(b)) => out.push((a * 16 + b) as u8),
            _ => return Err("Cabecera mal codificada".into()),
        }
    }
    String::from_utf8(out).map_err(|_| "Cabecera mal codificada".into())
}

/// Exportación a un destino elegido por el usuario en el diálogo de guardado.
pub fn write_text_export(dest: &Path, content: &str) -> Result<(), String> {
    if !["md", "html", "htm", "svg"].iter().any(|e| has_ext(dest, e)) {
        return Err("Formato no soportado".into());
    }
    write_atomic(dest, content.as_bytes()).map_err(err)
}

/// Ruta tal como la recibe la interfaz, que la parte por `/` (Windows también la acepta).
pub fn ui_path(p: &Path) -> String {
    let s = p.to_string_lossy();
    // En Unix `\` es un carácter válido en un nombre: no se toca.
    if cfg!(windows) { s.replace('\\', "/") } else { s.into_owned() }
}

/// Resultado de un guardado comparado.
#[derive(Debug, PartialEq, Serialize)]
#[serde(tag = "estado", rename_all = "lowercase")]
pub enum Guardado {
    Ok,
    Conflicto { disco: String },
}

#[derive(Clone)]
pub struct Vault {
    pub root: PathBuf,
}

impl Vault {
    pub fn open(path: &str) -> Result<Self, String> {
        let root = dunce::canonicalize(path).map_err(err)?;
        if !root.is_dir() {
            return Err("No es una carpeta".into());
        }
        Ok(Vault { root })
    }

    /// Acepta ruta relativa o absoluta, pero exige que quede dentro de la bóveda.
    pub fn resolve(&self, p: &str) -> Result<PathBuf, String> {
        let full = dunce::canonicalize(self.root.join(p)).map_err(err)?;
        if full.starts_with(&self.root) { Ok(full) } else { Err("Ruta fuera del vault".into()) }
    }

    /// Ruta relativa a la bóveda con separador `/`.
    pub fn rel(&self, p: &Path) -> String {
        p.strip_prefix(&self.root).unwrap_or(p).to_string_lossy().replace('\\', "/")
    }

    pub fn read_note(&self, path: &str) -> Result<String, String> {
        if fs::metadata(self.root.join(path)).is_err_and(|e| e.kind() == io::ErrorKind::NotFound) {
            return Err(NOT_FOUND.into());
        }
        fs::read_to_string(self.resolve(path)?).map_err(err)
    }

    pub fn write_note(&self, path: &str, content: &str) -> Result<(), String> {
        let full = self.root.join(path);
        let target = match full.try_exists() {
            // Borrada fuera de la app: se recrea si su carpeta sigue dentro de la bóveda.
            Ok(false) => {
                let parent = full.parent().and_then(Path::to_str).ok_or("Ruta no válida")?;
                self.resolve(parent)?.join(full.file_name().ok_or("Ruta no válida")?)
            }
            _ => self.resolve(path)?,
        };
        write_atomic(&target, content.as_bytes()).map_err(err)
    }

    /// Escribe solo si el disco sigue siendo `expected` (o ya es `content`, o no existe).
    /// El llamador serializa esto con renombrar, mover y borrar.
    pub fn save_note(&self, path: &str, expected: &str, content: &str) -> Result<Guardado, String> {
        match self.read_note(path) {
            Ok(disco) if disco != expected && disco != content => return Ok(Guardado::Conflicto { disco }),
            Ok(_) => {}
            Err(e) if e == NOT_FOUND => {}
            Err(e) => return Err(e),
        }
        self.write_note(path, content)?;
        Ok(Guardado::Ok)
    }

    pub fn create_dir(&self, parent: &str, name: &str) -> Result<PathBuf, String> {
        valid_name(name)?;
        let path = self.resolve(parent)?.join(name.trim());
        if path.exists() {
            return Err("Ya existe".into());
        }
        fs::create_dir(&path).map_err(err)?;
        Ok(path)
    }

    pub fn create_note(&self, dir: &str, name: &str) -> Result<PathBuf, String> {
        valid_name(name)?;
        let title = name.trim().trim_end_matches(".md");
        let path = self.resolve(dir)?.join(format!("{title}.md"));
        let mut f = fs::File::create_new(&path).map_err(|e| match e.kind() {
            io::ErrorKind::AlreadyExists => "Ya existe".into(),
            _ => e.to_string(),
        })?;
        f.write_all(format!("# {title}\n\n").as_bytes()).map_err(err)?;
        Ok(path)
    }

    /// Nota nueva con nombre libre; `body` recibe el título final.
    pub fn add_note(&self, dir: &str, stem: &str, body: impl FnOnce(&str) -> String) -> Result<PathBuf, String> {
        let dir = self.resolve(dir)?;
        let path = create_unique(&dir, stem, ".md", |i| format!(" ({i})"), b"").map_err(err)?;
        let title = path.file_stem().unwrap_or_default().to_string_lossy().into_owned();
        if let Err(e) = write_atomic(&path, body(&title).as_bytes()) {
            let _ = fs::remove_file(&path);
            return Err(e.to_string());
        }
        Ok(path)
    }

    pub fn import_md(&self, src: &str, dir: &str) -> Result<PathBuf, String> {
        let src = Path::new(src);
        if !has_ext(src, "md") {
            return Err("No es un archivo .md".into());
        }
        let stem = src.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_else(|| "Nota".into());
        let content = fs::read(src).map_err(err)?;
        let dir = self.resolve(dir)?;
        create_unique(&dir, &stem, ".md", |i| format!(" ({i})"), &content).map_err(err)
    }

    /// Copia un archivo cualquiera a la carpeta, por flujo y con nombre libre.
    pub fn import_file(&self, src: &str, dir: &str) -> Result<PathBuf, String> {
        let src = Path::new(src);
        if !src.is_file() {
            return Err("No es un archivo".into());
        }
        let name = src.file_name().ok_or("Ruta no válida")?.to_string_lossy();
        // Un nombre oculto no se vería en el árbol.
        let name = name.trim_start_matches('.');
        let (stem, ext) = match name.rfind('.') {
            Some(i) => name.split_at(i),
            None => (name, ""),
        };
        let path = create_unique(&self.resolve(dir)?, stem, ext, |i| format!(" ({i})"), b"").map_err(err)?;
        if let Err(e) = fs::copy(src, &path) {
            let _ = fs::remove_file(&path);
            return Err(err(e));
        }
        Ok(path)
    }

    pub fn rename_entry(&self, path: &str, new_name: &str) -> Result<PathBuf, String> {
        valid_name(new_name)?;
        let src = self.resolve(path)?;
        if src == self.root {
            return Err("No se puede renombrar la carpeta raíz".into());
        }
        let mut name = new_name.trim().to_string();
        // Los archivos conservan su extensión: `a.pdf` -> `b` es `b.pdf`.
        if let Some(ext) = src.extension().and_then(|e| e.to_str()).filter(|_| src.is_file())
            && !has_ext(Path::new(&name), ext)
        {
            name = format!("{name}.{ext}");
        }
        let dst = src.parent().ok_or("Ruta no válida")?.join(&name);
        self.relocate(src, dst, "Ya existe un elemento con ese nombre")
    }

    pub fn move_entry(&self, path: &str, dest_dir: &str) -> Result<PathBuf, String> {
        let src = self.resolve(path)?;
        let dir = self.resolve(dest_dir)?;
        if src == self.root {
            return Err("No se puede mover la carpeta raíz".into());
        }
        if !dir.is_dir() {
            return Err("El destino no es una carpeta".into());
        }
        if dir.starts_with(&src) {
            return Err("No se puede mover una carpeta dentro de sí misma".into());
        }
        let dst = dir.join(src.file_name().ok_or("Ruta no válida")?);
        self.relocate(src, dst, "Ya existe un elemento con ese nombre en el destino")
    }

    fn relocate(&self, src: PathBuf, dst: PathBuf, exists: &str) -> Result<PathBuf, String> {
        if dst == src {
            return Ok(src);
        }
        // En discos sin mayúsculas, `bio.md` -> `Bio.md` "existe": es el propio origen.
        if dst.exists() && (dst.is_symlink() || !dunce::canonicalize(&dst).is_ok_and(|p| p == src)) {
            return Err(exists.into());
        }
        let is_dir = src.is_dir();
        if is_dir {
            subjects::persist(self)?;
        }
        fs::rename(&src, &dst).map_err(err)?;
        if is_dir {
            // El movimiento ya está hecho: un subjects.json ilegible no lo convierte en error.
            let _ = subjects::folder_moved(self, &self.rel(&src), &self.rel(&dst));
        }
        Ok(dst)
    }

    pub fn delete_entry(&self, path: &str) -> Result<(), String> {
        let p = self.resolve(path)?;
        if p == self.root {
            return Err("No se puede eliminar la carpeta raíz".into());
        }
        trash::delete(&p).map_err(|e| e.to_string())
    }

    fn meta_path(&self, dir: &str, name: &str) -> Result<PathBuf, String> {
        valid_name(name)?;
        let dir = self.resolve(dir)?;
        let current = dir.join(".nuedu");
        for legacy_name in [".orbitrs", ".rsmd"] {
            let legacy = dir.join(legacy_name);
            if !legacy.is_dir() {
                continue;
            }
            if !current.exists() {
                fs::rename(&legacy, &current).map_err(err)?;
            } else if let Ok(entries) = fs::read_dir(&legacy) {
                for entry in entries.filter_map(Result::ok) {
                    let dest = current.join(entry.file_name());
                    if !dest.exists() && entry.path().is_file() {
                        let _ = fs::copy(entry.path(), dest);
                    }
                }
            }
        }
        Ok(current.join(name))
    }

    pub fn meta_read(&self, dir: &str, name: &str) -> Result<Option<String>, String> {
        let p = self.meta_path(dir, name)?;
        if !p.exists() {
            return Ok(None);
        }
        fs::read_to_string(p).map(Some).map_err(err)
    }

    pub fn meta_write(&self, dir: &str, name: &str, content: &str) -> Result<(), String> {
        let p = self.meta_path(dir, name)?;
        fs::create_dir_all(p.parent().ok_or("Ruta no válida")?).map_err(err)?;
        write_atomic(&p, content.as_bytes()).map_err(err)
    }

    /// Guarda en `adjuntos/` junto a la nota y devuelve la ruta relativa a ella.
    pub fn save_attachment(&self, note: &str, name: &str, bytes: &[u8]) -> Result<String, String> {
        valid_name(name)?;
        // Sin espacios ni caracteres que rompan `![alt](ruta)`.
        let name: String = name
            .trim()
            .chars()
            .map(|c| if c.is_whitespace() || c.is_control() || "()[]<>#?%|".contains(c) { '-' } else { c })
            .collect();
        let note = self.resolve(note)?;
        let dir = note.parent().filter(|_| note.is_file()).ok_or("La nota no es un archivo")?.join(ATTACHMENTS);
        fs::create_dir_all(&dir).map_err(err)?;
        let dir = dunce::canonicalize(dir).map_err(err)?;
        if !dir.starts_with(&self.root) {
            return Err("Ruta fuera del vault".into());
        }
        let (stem, ext) = match name.rfind('.') {
            Some(i) => name.split_at(i),
            None => (name.as_str(), ""),
        };
        let path = create_unique(&dir, stem, ext, |i| format!("-{i}"), bytes).map_err(err)?;
        Ok(format!("{ATTACHMENTS}/{}", path.file_name().unwrap_or_default().to_string_lossy()))
    }

    pub fn import_image(&self, src: &str, note: &str) -> Result<String, String> {
        let src = Path::new(src);
        if !IMAGES.iter().any(|e| has_ext(src, e)) {
            return Err("No es una imagen".into());
        }
        let bytes = fs::read(src).map_err(err)?;
        let name = src.file_name().ok_or("Ruta no válida")?.to_string_lossy();
        self.save_attachment(note, name.trim_start_matches('.'), &bytes)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testutil::Tmp;

    #[test]
    fn exporta_svg() {
        let t = Tmp::new();
        assert!(write_text_export(&t.0.join("esquema.svg"), "<svg/>").is_ok());
        assert!(write_text_export(&t.0.join("esquema.exe"), "").is_err());
    }

    #[test]
    fn escritura_atomica() {
        let t = Tmp::new();
        let p = t.file("a.md", "viejo");
        write_atomic(&p, b"nuevo").unwrap();
        assert_eq!(fs::read_to_string(&p).unwrap(), "nuevo");
        assert_eq!(fs::read_dir(t.path()).unwrap().count(), 1, "no quedan temporales");
        assert!(write_atomic(&t.path().join("no/existe.md"), b"x").is_err());
    }

    #[cfg(unix)]
    #[test]
    fn ruta_fuera_de_boveda_y_symlink() {
        let t = Tmp::new();
        let fuera = t.file("fuera.md", "secreto");
        t.file("boveda/a.md", "x");
        std::os::unix::fs::symlink(&fuera, t.path().join("boveda/enlace.md")).unwrap();
        let v = Vault::open(t.path().join("boveda").to_str().unwrap()).unwrap();
        assert!(v.resolve("a.md").is_ok());
        assert!(v.resolve("../fuera.md").is_err());
        assert!(v.resolve(fuera.to_str().unwrap()).is_err());
        assert!(v.write_note("enlace.md", "y").is_err());
        assert_eq!(fs::read_to_string(&fuera).unwrap(), "secreto");
    }

    #[test]
    fn recrea_nota_borrada_solo_dentro() {
        let t = Tmp::new();
        t.file("boveda/a.md", "x");
        let v = Vault::open(t.path().join("boveda").to_str().unwrap()).unwrap();
        fs::remove_file(v.root.join("a.md")).unwrap();
        assert_eq!(v.read_note("a.md"), Err(NOT_FOUND.into()));
        v.write_note(v.root.join("a.md").to_str().unwrap(), "y").unwrap();
        assert_eq!(v.read_note("a.md").unwrap(), "y");
        assert!(v.write_note("../fuera.md", "y").is_err());
        assert!(v.write_note("no/a.md", "y").is_err());
        assert!(!t.path().join("fuera.md").exists());
        #[cfg(unix)]
        {
            std::os::unix::fs::symlink(t.path().join("fuera.md"), v.root.join("roto.md")).unwrap();
            assert!(v.write_note("roto.md", "y").is_err());
            assert!(!t.path().join("fuera.md").exists());
        }
    }

    #[test]
    fn guardado_comparado() {
        let t = Tmp::new();
        t.file("a.md", "base");
        let v = Vault::open(t.path().to_str().unwrap()).unwrap();
        assert_eq!(v.save_note("a.md", "base", "mio"), Ok(Guardado::Ok));
        assert_eq!(v.save_note("a.md", "base", "mio"), Ok(Guardado::Ok), "ya estaba escrito");
        assert_eq!(v.save_note("a.md", "base", "otro"), Ok(Guardado::Conflicto { disco: "mio".into() }));
        assert_eq!(v.read_note("a.md").unwrap(), "mio");
        fs::remove_file(v.root.join("a.md")).unwrap();
        assert_eq!(v.save_note("a.md", "mio", "nuevo"), Ok(Guardado::Ok));
    }

    #[cfg(unix)]
    #[test]
    fn nota_nueva_fallida_no_queda_vacia() {
        let t = Tmp::new();
        let v = Vault::open(t.path().to_str().unwrap()).unwrap();
        let path = v.root.join("n.md");
        let result = v.add_note(".", "n", |_| {
            fs::remove_file(&path).unwrap();
            std::os::unix::fs::symlink("no/existe", &path).unwrap();
            "x".into()
        });
        assert!(result.is_err());
        assert_eq!(fs::read_dir(t.path()).unwrap().count(), 0);
    }

    #[test]
    fn archivos_copiados_sin_pisar_y_renombrar_conserva_extension() {
        let t = Tmp::new();
        let src = t.file("fuera/a.pdf", "pdf");
        fs::create_dir(t.path().join("b")).unwrap();
        let v = Vault::open(t.path().join("b").to_str().unwrap()).unwrap();
        let src = src.to_str().unwrap();
        assert_eq!(v.import_file(src, ".").unwrap(), v.root.join("a.pdf"));
        assert_eq!(v.import_file(src, ".").unwrap(), v.root.join("a (2).pdf"));
        assert_eq!(fs::read_to_string(v.root.join("a (2).pdf")).unwrap(), "pdf");
        assert!(v.import_file(v.root.to_str().unwrap(), ".").is_err());
        assert_eq!(v.rename_entry("a.pdf", "v1.2").unwrap(), v.root.join("v1.2.pdf"));
        assert_eq!(v.rename_entry("v1.2.pdf", "c.PDF").unwrap(), v.root.join("c.PDF"));
    }

    #[test]
    fn adjuntos_sin_pisar() {
        let t = Tmp::new();
        t.file("asig/n.md", "");
        let v = Vault::open(t.path().to_str().unwrap()).unwrap();
        assert_eq!(v.save_attachment("asig/n.md", "mi foto (1).png", b"1").unwrap(), "adjuntos/mi-foto--1-.png");
        assert_eq!(v.save_attachment("asig/n.md", "mi foto (1).png", b"2").unwrap(), "adjuntos/mi-foto--1--2.png");
        assert!(v.save_attachment("asig/n.md", "../x.png", b"").is_err());
        assert_eq!(percent_decode("a%20%C3%B1.png").unwrap(), "a ñ.png");
        assert!(percent_decode("%zz").is_err());
    }
}
