//! Búsqueda semántica y etiquetas sugeridas, en local.
use std::{
    collections::{HashMap, HashSet},
    fs,
    path::{Path, PathBuf},
    sync::atomic::AtomicBool,
    time::SystemTime,
};

use model2vec_rs::model::StaticModel;
use nuedu_core::{
    frontmatter,
    index::{self, plegar},
    vault::{Vault, ui_path},
};
use serde::Serialize;

const URL: &str = "https://huggingface.co/minishlab/blink-multilingual-64M/resolve/6107aafa513a61d25f7604a2f392f1c0caeca0c9";

/// (nombre, bytes, sha256) de la revisión fijada.
const FICHEROS: [(&str, u64, &str); 3] = [
    ("config.json", 89, "38526cfc629dd36c9eec41977ff6dcbf54f6f6da65bae8921c0acdaa4f7af6de"),
    ("tokenizer.json", 11_647_800, "ef35c27d219591f17dede1e0c14f4c5b9ccf5240faad4b1bb24bcbf51470b97d"),
    ("model.safetensors", 256_000_088, "e5709f744dde2ccdff6799e608308765cb55f7ca9287f33f38bfe2d4a965b3d0"),
];

/// Tamaño total de la descarga.
pub const BYTES: u64 = FICHEROS[0].1 + FICHEROS[1].1 + FICHEROS[2].1;

// shortcut: umbrales medidos con pocas notas; repetir con una bóveda real.
const UMBRAL: f32 = 0.15;
const UMBRAL_ETIQUETA: f32 = 0.15;
const TROZO: usize = 800;
const MAX_ETIQUETAS: usize = 5;

/// El hash se comprueba al descargar; aquí basta con el tamaño.
fn completo(dir: &Path, nombre: &str, bytes: u64) -> bool {
    fs::metadata(dir.join(nombre)).is_ok_and(|m| m.len() == bytes)
}

pub fn instalado(dir: &Path) -> bool {
    FICHEROS.iter().all(|(n, b, _)| completo(dir, n, *b))
}

/// Descarga lo que falte; `progreso` recibe los bytes acumulados del total.
pub fn descargar(dir: &Path, progreso: &mut dyn FnMut(u64), cancelar: &AtomicBool) -> Result<(), String> {
    let mut hecho = 0;
    for (nombre, bytes, sha) in FICHEROS {
        if !completo(dir, nombre, bytes) {
            let url = format!("{URL}/{nombre}");
            nuedu_descarga::descargar(&url, sha, &dir.join(nombre), bytes, &mut |n| progreso(hecho + n), cancelar)?;
        }
        hecho += bytes;
        progreso(hecho);
    }
    Ok(())
}

#[derive(Serialize)]
pub struct Parecida {
    pub path: String,
    pub name: String,
    pub excerpt: String,
}

/// Trozos de una nota como (extracto, vector), válidos mientras no cambien fecha ni tamaño.
type Cache = HashMap<PathBuf, ((SystemTime, u64), Vec<(String, Vec<f32>)>)>;

/// Modelo cargado y su caché; se descarta al cambiar de bóveda.
pub struct Motor {
    modelo: StaticModel,
    cache: Cache,
}

impl Motor {
    pub fn cargar(dir: &Path) -> Result<Motor, String> {
        let modelo = StaticModel::from_pretrained(dir, None, None, None)
            .map_err(|_| "No se pudo cargar el modelo; bórralo y descárgalo de nuevo".to_string())?;
        Ok(Motor { modelo: modelo.quantize_int8(), cache: Cache::new() })
    }

    pub fn buscar(&mut self, v: &Vault, q: &str, max: usize) -> Result<Vec<Parecida>, String> {
        let modelo = &self.modelo;
        refrescar(&mut self.cache, v, &|t| modelo.encode(t));
        let q = modelo.encode_single(q.trim());
        Ok(ordenar(&self.cache, &q, max))
    }

    /// `md` es la nota completa; `existentes`, las etiquetas de la bóveda.
    pub fn etiquetas(&self, md: &str, existentes: &[String]) -> Vec<String> {
        sugerir(md, existentes, &|t| self.modelo.encode(t))
    }
}

type Codificar<'a> = dyn Fn(&[String]) -> Vec<Vec<f32>> + 'a;

/// Producto escalar: el modelo devuelve vectores normalizados.
fn parecido(a: &[f32], b: &[f32]) -> f32 {
    a.iter().zip(b).map(|(x, y)| x * y).sum()
}

/// Por encabezados y, dentro, párrafos agrupados hasta unos `TROZO` caracteres.
fn trocear(md: &str) -> Vec<String> {
    let mut trozos: Vec<String> = Vec::new();
    let mut actual = String::new();
    for linea in frontmatter::split(md).1.lines() {
        let titulo = linea.starts_with('#') && linea.trim_start_matches('#').starts_with(' ');
        let largo = actual.chars().count();
        if titulo || (linea.trim().is_empty() && largo >= TROZO / 2) || largo >= TROZO {
            trozos.push(std::mem::take(&mut actual));
        }
        // Un párrafo de una sola línea larguísima se corta por palabras.
        for palabra in linea.split_inclusive(' ') {
            if actual.chars().count() >= TROZO {
                trozos.push(std::mem::take(&mut actual));
            }
            actual.push_str(palabra);
        }
        actual.push('\n');
    }
    trozos.push(actual);
    trozos.retain(|t| !t.trim().is_empty());
    trozos
}

fn nombre(path: &Path) -> String {
    path.file_stem().unwrap_or_default().to_string_lossy().into_owned()
}

/// Vectoriza solo lo que cambió y olvida lo borrado.
fn refrescar(cache: &mut Cache, v: &Vault, codificar: &Codificar) {
    let mut viejo = std::mem::take(cache);
    for (path, fecha, bytes) in index::notas(v) {
        let clave = (fecha, bytes);
        if let Some(entrada) = viejo.remove(&path).filter(|(k, _)| *k == clave) {
            cache.insert(path, entrada);
            continue;
        }
        let Ok(md) = fs::read_to_string(&path) else { continue };
        let titulo = nombre(&path);
        let mut trozos = trocear(&md);
        // Una nota vacía se encuentra por su título.
        if trozos.is_empty() {
            trozos.push(String::new());
        }
        let textos: Vec<String> = trozos.iter().map(|t| format!("{titulo}\n\n{t}")).collect();
        let vectores = codificar(&textos);
        let trozos = trozos.iter().map(|t| extracto(t)).zip(vectores).collect();
        cache.insert(path, (clave, trozos));
    }
}

fn extracto(trozo: &str) -> String {
    trozo.split_whitespace().collect::<Vec<_>>().join(" ").chars().take(180).collect()
}

/// Cada nota puntúa por su mejor trozo.
fn ordenar(cache: &Cache, q: &[f32], max: usize) -> Vec<Parecida> {
    let mut notas: Vec<(f32, &PathBuf, &str)> = cache
        .iter()
        .filter_map(|(path, (_, trozos))| {
            let (p, texto) =
                trozos.iter().map(|(t, v)| (parecido(q, v), t)).max_by(|a, b| a.0.total_cmp(&b.0))?;
            (p >= UMBRAL).then_some((p, path, texto.as_str()))
        })
        .collect();
    notas.sort_by(|a, b| b.0.total_cmp(&a.0).then_with(|| a.1.cmp(b.1)));
    notas
        .into_iter()
        .take(max)
        .map(|(_, path, texto)| Parecida { path: ui_path(path), name: nombre(path), excerpt: texto.into() })
        .collect()
}

const VACIAS: &str = "a al algo algunas algunos ante antes aqui asi aunque cada como con contra cual cuales cuando \
    de del desde donde dos durante e el ella ellas ellos en entre era eran es esa esas ese eso esos esta estan estas \
    este esto estos fue fueron ha han hace hacia hasta hay la las le les lo los mas me mediante mi mientras muy ni no \
    nos o otra otras otro otros para pero poco por porque puede pueden que quien se sea segun ser si sido sin sobre \
    solo son su sus tal tambien tan tanto te tiene tienen todo todos tras tres tu u un una unas uno unos usa y ya \
    ejemplo forma tipo parte partes tema apuntes nota notas clase resumen introduccion \
    the of and or to in is are was were be been this that these those for with from by on at as it its an not can \
    which when where how what than then also into about notes";

/// Palabra sin signos alrededor, si sirve como etiqueta.
fn termino(palabra: &str, vacias: &HashSet<&str>) -> Option<String> {
    let p = palabra.trim_matches(|c: char| !c.is_alphanumeric());
    let valida = p.chars().count() >= 3
        && p.chars().any(char::is_alphabetic)
        && p.chars().all(|c| c.is_alphanumeric() || c == '-')
        && !vacias.contains(plegar(p).as_str());
    // Las siglas conservan las mayúsculas.
    let sigla = p.chars().filter(|c| c.is_uppercase()).count() > 1;
    valida.then(|| if sigla { p.to_string() } else { p.to_lowercase() })
}

/// Palabras de título y encabezados, negritas cortas y términos repetidos.
fn candidatos(cuerpo: &str) -> Vec<String> {
    let vacias: HashSet<&str> = VACIAS.split_whitespace().collect();
    let mut out: Vec<String> = Vec::new();
    let mut veces: HashMap<String, (usize, String)> = HashMap::new();
    for linea in cuerpo.lines() {
        for (i, negrita) in linea.split("**").enumerate() {
            let palabras: Vec<&str> = negrita.split_whitespace().collect();
            if i % 2 == 1 && (2..=3).contains(&palabras.len()) {
                let frase = negrita.trim_matches(|c: char| !c.is_alphanumeric()).to_lowercase();
                if !frase.contains([',', '#', '[', ']']) {
                    out.push(frase);
                }
            } else if i % 2 == 1 && palabras.len() == 1 {
                out.extend(termino(negrita, &vacias));
            }
        }
        for t in linea.split_whitespace().filter_map(|p| termino(p, &vacias)) {
            if linea.starts_with('#') {
                out.push(t.clone());
            }
            veces.entry(plegar(&t)).or_insert((0, t)).0 += 1;
        }
    }
    let mut repetidos: Vec<_> = veces.into_values().filter(|(n, _)| *n >= 2).collect();
    repetidos.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| a.1.cmp(&b.1)));
    out.extend(repetidos.into_iter().map(|(_, t)| t));
    out
}

/// Primero etiquetas de la bóveda parecidas; se completa con candidatos, penalizando la redundancia.
fn sugerir(md: &str, existentes: &[String], codificar: &Codificar) -> Vec<String> {
    let trozos = trocear(md);
    if trozos.is_empty() {
        return vec![];
    }
    let mut nota: Vec<f32> = vec![];
    for v in codificar(&trozos) {
        nota.resize(v.len(), 0.0);
        nota.iter_mut().zip(v).for_each(|(a, b)| *a += b);
    }
    let norma = parecido(&nota, &nota).sqrt().max(f32::EPSILON);
    nota.iter_mut().for_each(|x| *x /= norma);

    let mut vistas: HashSet<String> = frontmatter::tags(md).iter().map(|t| plegar(t)).collect();
    let mut puntuar = |textos: Vec<String>| {
        let textos: Vec<String> = textos.into_iter().filter(|t| vistas.insert(plegar(t))).collect();
        let vectores = codificar(&textos);
        textos.into_iter().zip(vectores).map(|(t, v)| (parecido(&nota, &v), t, v)).collect::<Vec<_>>()
    };

    let mut propias = puntuar(existentes.to_vec());
    propias.retain(|(p, ..)| *p >= UMBRAL_ETIQUETA);
    propias.sort_by(|a, b| b.0.total_cmp(&a.0));
    propias.truncate(MAX_ETIQUETAS);
    let mut resto = puntuar(candidatos(frontmatter::split(md).1));

    let mut elegidas = propias;
    while elegidas.len() < MAX_ETIQUETAS {
        let valor = |(p, _, v): &(f32, String, Vec<f32>)| {
            p - 0.5 * elegidas.iter().map(|e| parecido(v, &e.2)).fold(0.0, f32::max)
        };
        let Some(i) = (0..resto.len()).max_by(|&a, &b| valor(&resto[a]).total_cmp(&valor(&resto[b]))) else { break };
        let mejor = resto.swap_remove(i);
        elegidas.push(mejor);
    }
    elegidas.into_iter().map(|(_, t, _)| t).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    struct Tmp(PathBuf);

    impl Tmp {
        fn new(nombre: &str) -> Self {
            let dir = std::env::temp_dir().join(format!("nuedu-semantica-{nombre}-{}", std::process::id()));
            let _ = fs::remove_dir_all(&dir);
            fs::create_dir_all(&dir).unwrap();
            Tmp(dir)
        }
        fn file(&self, rel: &str, md: &str) {
            fs::write(self.0.join(rel), md).unwrap();
        }
        fn vault(&self) -> Vault {
            Vault::open(self.0.to_str().unwrap()).unwrap()
        }
    }

    impl Drop for Tmp {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    /// Modelo falso: dos ejes, «célula» y lo demás.
    fn falso(textos: &[String]) -> Vec<Vec<f32>> {
        textos.iter().map(|t| if t.contains("célula") { vec![1.0, 0.0] } else { vec![0.0, 1.0] }).collect()
    }

    #[test]
    fn trocea_por_encabezados_y_parrafos_sin_frontmatter() {
        let md = format!("---\nicono: x\n---\nintro\n# Uno\ntexto\n## Dos\n{}\n", "palabra ".repeat(300));
        let t = trocear(&md);
        assert_eq!(&t[..2], ["intro\n", "# Uno\ntexto\n"]);
        assert!(t.len() >= 5 && t.iter().all(|t| t.chars().count() < TROZO + 20), "{}", t.len());
        assert!(trocear("---\na: 1\n---\n\n").is_empty());
    }

    #[test]
    fn la_cache_se_invalida_y_olvida_lo_borrado() {
        let t = Tmp::new("cache");
        t.file("a.md", "la célula\n");
        t.file("b.md", "otra cosa\n");
        let v = t.vault();
        let mut cache = Cache::new();
        let buscar = |cache: &mut Cache| {
            refrescar(cache, &v, &falso);
            ordenar(cache, &[1.0, 0.0], 8).into_iter().map(|p| p.name).collect::<Vec<_>>()
        };
        assert_eq!(buscar(&mut cache), ["a"]);
        refrescar(&mut cache, &v, &|_| panic!("sin cambios no se vectoriza"));
        t.file("b.md", "ahora trata de la célula\n");
        assert_eq!(buscar(&mut cache), ["a", "b"]);
        fs::remove_file(t.0.join("a.md")).unwrap();
        assert_eq!(buscar(&mut cache), ["b"]);
    }

    #[test]
    fn no_sugiere_las_etiquetas_que_ya_tiene() {
        let md = "---\netiquetas: [Biología, mitosis]\n---\n# Mitosis\nLa célula se divide. La célula crece.\n";
        let existentes = ["biologia".into(), "Células".into()];
        let s = sugerir(md, &existentes, &|t| t.iter().map(|_| vec![1.0, 0.0]).collect());
        assert_eq!(s[0], "Células");
        assert!(s.contains(&"célula".into()), "{s:?}");
        assert!(s.len() <= MAX_ETIQUETAS && !s.iter().any(|e| ["biologia", "mitosis"].contains(&plegar(e).as_str())));
    }

    /// `NUEDU_MODELO=<carpeta> cargo test -p nuedu-semantica -- --ignored --nocapture`
    #[test]
    #[ignore = "necesita el modelo descargado (NUEDU_MODELO)"]
    fn con_el_modelo_real_encuentra_crispr_por_significado() {
        let dir = PathBuf::from(std::env::var("NUEDU_MODELO").expect("falta NUEDU_MODELO"));
        assert!(instalado(&dir));
        let t = Tmp::new("real");
        let crispr = "# CRISPR-Cas: mecanismo molecular\n\nEl ARN guía se aparea con la secuencia diana del ADN, \
            junto a un motivo PAM. La nucleasa **Cas9** corta las dos hebras. La célula repara la rotura por unión de \
            extremos no homólogos, que introduce inserciones o deleciones, o por recombinación homóloga con un molde.\n";
        assert!(!plegar(crispr).contains(&plegar("edición genética")));
        t.file("CRISPR-Cas.md", crispr);
        t.file("Fotosíntesis.md", "Los cloroplastos captan la luz y fijan dióxido de carbono en el ciclo de Calvin.\n");
        t.file("Ciclo de Krebs.md", "La acetil-CoA se oxida en la mitocondria y genera NADH y FADH2.\n");
        t.file("Mitosis.md", "Profase, metafase, anafase y telofase reparten los cromosomas entre dos células hijas.\n");
        t.file("Revolución francesa.md", "La toma de la Bastilla en 1789 puso fin al Antiguo Régimen.\n");
        t.file("Derivadas.md", "La derivada mide la tasa de cambio instantánea de una función.\n");
        t.file("Oferta y demanda.md", "El precio de equilibrio iguala la cantidad ofrecida y la demandada.\n");
        t.file("Tortilla.md", "Pelar las patatas, freírlas despacio y cuajar con huevo batido.\n");

        let mut motor = Motor::cargar(&dir).unwrap();
        let nombres: Vec<_> =
            motor.buscar(&t.vault(), "edición genética", 8).unwrap().into_iter().map(|p| p.name).collect();
        println!("búsqueda: {nombres:?}");
        assert!(nombres.iter().take(3).any(|n| n == "CRISPR-Cas"), "{nombres:?}");

        let existentes = ["biología molecular".into(), "historia".into(), "cocina".into()];
        let sugeridas = motor.etiquetas(crispr, &existentes);
        println!("etiquetas: {sugeridas:?}");
        assert!(sugeridas.contains(&"biología molecular".into()), "{sugeridas:?}");
        assert!(!sugeridas.iter().any(|e| e == "historia" || e == "cocina"), "{sugeridas:?}");
    }
}
