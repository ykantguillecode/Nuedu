//! Tarjetas extraídas de las notas. Sin red ni IA; las notas no se modifican.
use std::collections::HashSet;

use serde::{Deserialize, Serialize};

use crate::frontmatter;

#[derive(Serialize, Deserialize, Clone, Copy, PartialEq, Eq, Debug)]
pub enum TipoTarjeta { Manual, Definicion, Hueco, Lista, Tabla, Formula }

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Tarjeta {
    pub id: String,
    pub tipo: TipoTarjeta,
    pub pregunta: String,
    pub respuesta: String,
    /// Ruta de interfaz de la nota.
    pub nota: String,
    pub linea: usize,
    /// Encabezado bajo el que está.
    pub contexto: String,
}

const MAX_PREGUNTA: usize = 200;
const MAX_RESPUESTA: usize = 600;

/// Verbos de definición, los largos primero.
const VERBOS: [&str; 11] = [
    "se define como", "se definen como", "se denomina", "se denominan", "consiste en", "consisten en",
    "is defined as", "are defined as", "refers to", "es", "son",
];
const VERBOS_EN: [&str; 2] = ["is", "are"];
/// Pronombres y negaciones que no pueden formar parte del término.
const PRONOMBRES: [&str; 24] = [
    "esto", "este", "esta", "estos", "estas", "eso", "ese", "esa", "lo", "que", "no", "hay", "ello",
    "this", "that", "these", "those", "it", "there", "what", "which", "who", "how", "not",
];
/// Conectores que delatan que la frase no empieza por el término.
const CONECTORES: [&str; 22] = [
    "además", "también", "así", "sin", "pero", "por", "cuando", "si", "como", "porque", "él", "ella",
    "however", "also", "thus", "so", "if", "when", "where", "here", "he", "she",
];
const ARTICULOS: [&str; 10] = ["el", "la", "los", "las", "un", "una", "the", "a", "an", "unas"];

/// Minúsculas, sin acentos ni puntuación y con un solo espacio entre palabras.
pub fn normalizar(s: &str) -> String {
    let plano: String = s
        .to_lowercase()
        .chars()
        .map(|c| match c {
            'á' | 'à' | 'ä' | 'â' => 'a',
            'é' | 'è' | 'ë' | 'ê' => 'e',
            'í' | 'ì' | 'ï' | 'î' => 'i',
            'ó' | 'ò' | 'ö' | 'ô' => 'o',
            'ú' | 'ù' | 'ü' | 'û' => 'u',
            c if c.is_alphanumeric() => c,
            _ => ' ',
        })
        .collect();
    plano.split_whitespace().collect::<Vec<_>>().join(" ")
}

// FNV-1a a mano: `DefaultHasher` no es estable entre versiones.
fn id(tipo: TipoTarjeta, pregunta: &str) -> String {
    let h = format!("{tipo:?}|{}", normalizar(pregunta))
        .bytes()
        .fold(0xcbf2_9ce4_8422_2325_u64, |h, b| (h ^ u64::from(b)).wrapping_mul(0x0100_0000_01b3));
    format!("{h:016x}")
}

/// Quita imágenes, enlaces y negritas; conserva código y fórmulas.
fn limpiar(s: &str) -> String {
    let mut out = String::new();
    let mut rest = s;
    while let Some(i) = rest.find('[') {
        let image = rest[..i].ends_with('!');
        out.push_str(&rest[..i - usize::from(image)]);
        let tail = &rest[i..];
        if let Some((inner, after)) = tail.strip_prefix("[[").and_then(|t| t.split_once("]]")) {
            if !image {
                out.push_str(inner.rsplit('|').next().unwrap_or(inner));
            }
            rest = after;
        } else if let Some((label, after)) = tail[1..].split_once("](")
            && let Some((_, after)) = after.split_once(')')
            && !label.contains('[')
        {
            if !image {
                out.push_str(label);
            }
            rest = after;
        } else {
            out.push('[');
            rest = &tail[1..];
        }
    }
    out.push_str(rest);
    out.replace("**", "").trim().to_string()
}

/// (sangría, texto) si la línea es un punto de lista.
fn punto(line: &str) -> Option<(usize, &str)> {
    let t = line.trim_start();
    let indent = line.len() - t.len();
    let digits = t.len() - t.trim_start_matches(|c: char| c.is_ascii_digit()).len();
    let rest = if digits > 0 {
        t[digits..].strip_prefix(". ").or_else(|| t[digits..].strip_prefix(") "))?
    } else {
        ["- ", "* ", "+ "].iter().find_map(|m| t.strip_prefix(m))?
    };
    Some((indent, rest.trim()))
}

/// Líneas útiles: `None` en frontmatter, código y fórmulas de varias líneas.
fn lineas(md: &str) -> Vec<Option<&str>> {
    let body = frontmatter::split(md).1;
    let saltadas = md[..md.len() - body.len()].lines().count();
    let mut out: Vec<Option<&str>> = vec![None; saltadas];
    let mut cerca: Option<&str> = None;
    let (mut math, mut en_lista, mut vacia) = (false, false, true);
    for line in body.lines() {
        let mut t = line.trim_start();
        while let Some(r) = t.strip_prefix('>') {
            t = r.trim_start();
        }
        let visible = if let Some(c) = cerca {
            if t.starts_with(c) {
                cerca = None;
            }
            None
        } else if math {
            math = !t.contains("$$");
            None
        } else if let Some(c) = ["```", "~~~"].into_iter().find(|c| t.starts_with(c)) {
            cerca = Some(c);
            None
        } else if t.starts_with("$$") && t.matches("$$").count() == 1 {
            math = true;
            None
        } else if vacia && !en_lista && (line.starts_with("    ") || line.starts_with('\t')) && punto(line).is_none() {
            None // bloque de código sangrado
        } else {
            // En una cita se quita el `>`; en lo demás se conserva la sangría.
            Some(if line.trim_start().starts_with('>') { t } else { line })
        };
        if let Some(l) = visible {
            if punto(l).is_some() {
                en_lista = true;
            } else if !l.trim().is_empty() && !l.starts_with([' ', '\t']) {
                en_lista = false;
            }
            vacia = l.trim().is_empty();
        }
        out.push(visible);
    }
    out
}

fn celdas(line: &str) -> Vec<String> {
    let t = line.trim().replace("\\|", "\u{1}");
    let t = t.strip_prefix('|').unwrap_or(&t);
    let t = t.strip_suffix('|').unwrap_or(t);
    t.split('|').map(|c| limpiar(&c.replace('\u{1}', "|"))).collect()
}

fn es_separador(line: &str) -> bool {
    let t = line.trim();
    t.contains('-') && t.contains('|') && t.chars().all(|c| matches!(c, '|' | '-' | ':' | ' '))
}

fn es_formula(s: &str) -> bool {
    let s = s.trim().trim_end_matches(['.', ';', ',']);
    let d = if s.starts_with("$$") { "$$" } else { "$" };
    s.len() > 2 * d.len()
        && s.strip_prefix(d).and_then(|r| r.strip_suffix(d)).is_some_and(|r| !r.contains('$'))
}

/// Reglas 2: `**Término**: texto`, o `- Término: texto` con un término corto.
fn termino(text: &str, en_lista: bool) -> Option<(&str, &str)> {
    if let Some((term, rest)) = text.strip_prefix("**").and_then(|r| r.split_once("**")) {
        let def = match term.strip_suffix(':') {
            Some(_) => rest,
            None => rest.trim_start().strip_prefix(':')?,
        };
        return Some((term.trim_end_matches(':'), def));
    }
    let (term, def) = text.split_once(": ").filter(|_| en_lista)?;
    (term.split_whitespace().count() <= 6 && !term.contains(['$', '`', '.', '?'])).then_some((term, def))
}

/// Regla 3: `El X es …`.
fn definicion(parrafo: &str) -> Option<(String, String)> {
    let texto = limpiar(parrafo);
    let mut words: Vec<&str> = texto.split_whitespace().collect();
    if words.first().is_some_and(|w| ARTICULOS.contains(&w.to_lowercase().as_str())) {
        words.remove(0);
    }
    let lower: Vec<String> = words.iter().map(|w| w.to_lowercase()).collect();
    for i in 1..words.len().min(7) {
        let largo = VERBOS.iter().chain(&VERBOS_EN).find_map(|v| {
            let n = v.split(' ').count();
            (lower.get(i..i + n)?.join(" ") == *v).then_some(n)
        });
        let Some(n) = largo else { continue };
        let termino = words[..i].join(" ");
        let mal = termino.contains([',', ':', '.', ';', '?', '!', '¿', '¡', '|'])
            || CONECTORES.contains(&lower[0].as_str())
            || lower[..i].iter().any(|w| PRONOMBRES.contains(&w.as_str()));
        let def = words[i + n..].join(" ");
        return (!mal && words.len() >= i + n + 2 && !def.ends_with(':')).then_some((termino, def));
    }
    None
}

/// Regla 7: frase con una sola negrita y 6 o más palabras.
fn hueco(text: &str) -> Option<(String, String)> {
    if text.matches("**").count() != 2 {
        return None;
    }
    let (antes, resto) = text.split_once("**")?;
    let (negrita, despues) = resto.split_once("**")?;
    let ini = [". ", "? ", "! "].iter().filter_map(|s| antes.rfind(s).map(|i| i + 2)).max().unwrap_or(0);
    let fin = [". ", "? ", "! "].iter().filter_map(|s| despues.find(s).map(|i| i + 1)).min().unwrap_or(despues.len());
    let (antes, despues) = (&antes[ini..], &despues[..fin]);
    let palabras = format!("{antes}{negrita}{despues}").split_whitespace().count();
    let negrita = limpiar(negrita);
    (palabras >= 6 && !negrita.is_empty()).then(|| (limpiar(&format!("{antes}____{despues}")), negrita))
}

/// Puntos de primer nivel de la lista que sigue a la línea `i`.
fn lista(ls: &[Option<&str>], i: usize, sangria_intro: Option<usize>) -> Option<String> {
    let mut items = Vec::new();
    let mut nivel = None;
    for l in &ls[i + 1..] {
        let Some(l) = l else { break };
        if l.trim().is_empty() {
            continue;
        }
        match punto(l) {
            Some((ind, text)) => {
                // Bajo un punto de lista, solo cuentan sus hijos.
                if sangria_intro.is_some_and(|s| ind <= s) || nivel.is_some_and(|n| ind < n) {
                    break;
                }
                if *nivel.get_or_insert(ind) == ind {
                    let text = ["[ ] ", "[x] ", "[X] "].iter().find_map(|m| text.strip_prefix(m)).unwrap_or(text);
                    items.push(format!("• {}", limpiar(text)));
                }
            }
            None if nivel.is_some_and(|n| l.len() - l.trim_start().len() > n) => {}
            None => break,
        }
    }
    (2..=8).contains(&items.len()).then(|| items.join("\n"))
}

pub fn extraer(md: &str, nota: &str) -> Vec<Tarjeta> {
    use TipoTarjeta::*;
    let ls = lineas(md);
    let mut out: Vec<Tarjeta> = Vec::new();
    let mut vistas = HashSet::new();
    let mut contexto = String::new();
    let mut add = |tipo, pregunta: &str, respuesta: &str, linea: usize, contexto: &str| {
        let pregunta = limpiar(pregunta);
        let mut respuesta = limpiar(respuesta);
        if normalizar(&pregunta).is_empty() || respuesta.is_empty() || pregunta.chars().count() > MAX_PREGUNTA {
            return;
        }
        if let Some((i, _)) = respuesta.char_indices().nth(MAX_RESPUESTA - 1) {
            respuesta.truncate(i);
            respuesta.push('…');
        }
        let id = id(tipo, &pregunta);
        if vistas.insert(id.clone()) {
            out.push(Tarjeta { id, tipo, pregunta, respuesta, nota: nota.into(), linea, contexto: contexto.into() });
        }
    };

    let mut i = 0;
    while i < ls.len() {
        let n = i;
        i += 1;
        let Some(line) = ls[n] else { continue };
        let t = line.trim();
        if t.is_empty() {
            continue;
        }
        let hashes = t.len() - t.trim_start_matches('#').len();
        if (1..=6).contains(&hashes) && t[hashes..].starts_with(' ') {
            contexto = limpiar(&t[hashes..]);
            let titulo = contexto.trim_end_matches(':');
            if let Some(r) = lista(&ls, n, None) {
                add(Lista, titulo, &r, n + 1, &contexto);
            }
            continue;
        }
        // Regla 4: la tabla entera.
        if t.contains('|') && ls.get(n + 1).copied().flatten().is_some_and(es_separador) {
            let cabecera = celdas(t);
            i = n + 2;
            while let Some(row) = ls.get(i).copied().flatten().filter(|r| r.contains('|')) {
                let c = celdas(row);
                let resto: Vec<String> = cabecera
                    .iter()
                    .zip(&c)
                    .skip(1)
                    .filter(|(_, v)| !v.is_empty())
                    .map(|(h, v)| if h.is_empty() { v.clone() } else { format!("{h}: {v}") })
                    .collect();
                if cabecera.len() >= 2 {
                    add(Tabla, &c[0], &resto.join("\n"), i + 1, &contexto);
                }
                i += 1;
            }
            continue;
        }
        let item = punto(line);
        let text = item.map_or(t, |(_, s)| s);
        if ["[ ] ", "[x] ", "[X] "].iter().any(|m| text.starts_with(m)) || text.starts_with('|') {
            continue;
        }

        if let Some((q, a)) = text.split_once(" :: ") {
            add(Manual, q, a, n + 1, &contexto);
        } else if let Some((q, a)) = termino(text, item.is_some()).filter(|(_, a)| !a.trim().is_empty()) {
            add(if es_formula(a) { Formula } else { Definicion }, q, a, n + 1, &contexto);
        } else if let Some(intro) = text.strip_suffix(':') {
            if let Some(r) = lista(&ls, n, item.map(|(s, _)| s)) {
                add(Lista, intro, &r, n + 1, &contexto);
            }
        } else {
            let inicio = item.is_none()
                && !line.starts_with([' ', '\t'])
                && (n == 0 || ls[n - 1].is_none_or(|p| p.trim().is_empty() || p.starts_with('#')));
            // Un párrafo partido en varias líneas se junta para la definición.
            let mut parrafo = text.to_string();
            if inicio {
                for l in ls[n + 1..].iter().map_while(|l| *l) {
                    if parrafo.ends_with(['.', '!', '?', ':']) || l.trim().is_empty() || punto(l).is_some()
                        || l.trim_start().starts_with(['#', '|', '$']) || l.contains(" :: ")
                    {
                        break;
                    }
                    parrafo.push(' ');
                    parrafo.push_str(l.trim());
                }
            }
            if let Some((q, a)) = inicio.then(|| definicion(&parrafo)).flatten() {
                add(Definicion, &q, &a, n + 1, &contexto);
            } else if let Some((q, a)) = text.split_once(": ").filter(|(q, a)| !q.contains('$') && es_formula(a)) {
                add(Formula, q, a, n + 1, &contexto);
            } else if let Some((q, a)) = hueco(text) {
                add(Hueco, &q, &a, n + 1, &contexto);
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use TipoTarjeta::*;

    fn pares(md: &str) -> Vec<(TipoTarjeta, String, String)> {
        extraer(md, "n.md").into_iter().map(|t| (t.tipo, t.pregunta, t.respuesta)).collect()
    }

    fn una(md: &str) -> (TipoTarjeta, String, String) {
        let mut p = pares(md);
        assert_eq!(p.len(), 1, "{md:?} -> {p:?}");
        p.remove(0)
    }

    fn es(md: &str, tipo: TipoTarjeta, q: &str, a: &str) {
        assert_eq!(una(md), (tipo, q.into(), a.into()), "{md:?}");
    }

    #[test]
    fn una_regla_cada_una() {
        es("- ¿Capital de Francia? :: **París**", Manual, "¿Capital de Francia?", "París");
        es("**Mitosis**: división celular.", Definicion, "Mitosis", "división celular.");
        es("- **Meiosis:** dos divisiones", Definicion, "Meiosis", "dos divisiones");
        es("- Ribosoma: sintetiza proteínas", Definicion, "Ribosoma", "sintetiza proteínas");
        es("La célula es la unidad básica de la vida.", Definicion, "célula", "la unidad básica de la vida.");
        es("Un enzima se define como un catalizador\nde origen biológico.", Definicion, "enzima", "un catalizador de origen biológico.");
        es("Osmosis is the movement of water.", Definicion, "Osmosis", "the movement of water.");
        es("| Orgánulo | Función |\n|---|---|\n| Núcleo | ADN \\| ARN |", Tabla, "Núcleo", "Función: ADN | ARN");
        es("## Tipos de ARN\n\n- mensajero\n- de transferencia\n  - nota\n- ribosómico", Lista, "Tipos de ARN", "• mensajero\n• de transferencia\n• ribosómico");
        es("Sus funciones son:\n1. sostén\n2. reserva", Lista, "Sus funciones son", "• sostén\n• reserva");
        es("Energía: $$E = mc^2$$", Formula, "Energía", "$$E = mc^2$$");
        es("En la fotosíntesis se libera **oxígeno** a la atmósfera.", Hueco, "En la fotosíntesis se libera ____ a la atmósfera.", "oxígeno");
    }

    #[test]
    fn lo_que_no_es_tarjeta() {
        for md in [
            "Se usa std::vec en el ejemplo",
            "Esto es muy importante para el examen.",
            "La célula no es un virus cualquiera.",
            "Además, la mitosis es un proceso complejo.",
            "```\nclave :: valor\n```",
            "Texto:\n\n    clave :: valor",
            "---\ntitulo: a :: b\n---\n",
            "$$\na :: b\n$$",
            "- [ ] Entregar: la práctica",
            "Es **corto** así",
            "## Uno\n- solo",
            "![La mitosis es esto](a.png)",
        ] {
            assert!(pares(md).is_empty(), "{md:?} -> {:?}", pares(md));
        }
    }

    #[test]
    fn id_estable_linea_y_contexto() {
        let a = &extraer("---\nx: 1\n---\n# Tema\n**ADN**: ácido", "a.md")[0];
        let b = &extraer("**adn**: otra respuesta", "b.md")[0];
        assert_eq!((a.linea, a.contexto.as_str()), (5, "Tema"));
        assert_eq!(a.id, b.id);
        assert_eq!(a.id.len(), 16);
        // Fijo entre versiones: cambiarlo borraría el progreso.
        assert_eq!(id(Manual, "Hola"), id(Manual, " ¡HOLA! "));
        assert_ne!(id(Manual, "Hola"), id(Definicion, "Hola"));
    }

    #[test]
    fn limites_y_enlaces() {
        assert!(pares(&format!("{} :: x", "a".repeat(201))).is_empty());
        assert_eq!(una(&format!("q :: {}", "á".repeat(700))).2.chars().count(), 600);
        es("[[Nota|alias]] y [web](http://x) :: ![i](a.png) [a]", Manual, "alias y web", "[a]");
    }
}
