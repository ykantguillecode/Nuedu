//! Simulacros de examen a partir de las tarjetas.
use std::{
    sync::Mutex,
    time::{SystemTime, UNIX_EPOCH},
};

use serde::{Deserialize, Serialize};

use crate::{
    cards::{Tarjeta, normalizar},
    review::{Ambito, escribir_json, leer_json},
    vault::Vault,
};

#[derive(Serialize, Deserialize, Clone, Copy, PartialEq, Eq, Debug)]
pub enum TipoPregunta { Test, VerdaderoFalso, Corta, Desarrollo }

#[derive(Serialize, Deserialize, Clone)]
pub struct Opciones {
    pub n: usize,
    pub tipos: Vec<TipoPregunta>,
    pub semilla: u64,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct Pregunta {
    pub tipo: TipoPregunta,
    /// La pregunta de la tarjeta, sin texto de interfaz.
    pub enunciado: String,
    /// Test: las respuestas a elegir. Verdadero/falso: la respuesta propuesta.
    pub opciones: Vec<String>,
    /// Test: índice en `opciones`. Verdadero/falso: 0 verdadero, 1 falso.
    pub correcta: Option<usize>,
    pub respuesta: String,
    pub tarjeta: String,
    pub nota: String,
    pub linea: usize,
}

#[derive(Serialize, Deserialize, Clone, Default)]
pub struct Respuesta {
    pub opcion: Option<usize>,
    pub texto: String,
    /// Autoevaluación (0, ½ o 1).
    pub puntos: Option<f64>,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct Resultado {
    /// De 0 a 10.
    pub nota: f64,
    pub puntos: Vec<f64>,
    /// Por qué no quedó en el historial.
    pub aviso: Option<String>,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct ResumenExamen {
    /// Segundos desde 1970.
    pub fecha: i64,
    pub nota: f64,
    pub preguntas: usize,
    pub segundos: u32,
    pub ambito: Ambito,
}

// splitmix64: determinista con la semilla y sin dependencias.
struct Azar(u64);

impl Azar {
    fn hasta(&mut self, n: usize) -> usize {
        self.0 = self.0.wrapping_add(0x9e37_79b9_7f4a_7c15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
        ((z ^ (z >> 31)) % n as u64) as usize
    }
    fn barajar<T>(&mut self, v: &mut [T]) {
        for i in (1..v.len()).rev() {
            v.swap(i, self.hasta(i + 1));
        }
    }
}

/// Respuestas de otras tarjetas del mismo tipo, distintas y de longitud parecida.
fn distractores(t: &Tarjeta, todas: &[Tarjeta], azar: &mut Azar) -> Vec<String> {
    let mut vistas = std::collections::HashSet::from([normalizar(&t.respuesta)]);
    let mut c: Vec<&Tarjeta> = todas
        .iter()
        .filter(|o| o.tipo == t.tipo && vistas.insert(normalizar(&o.respuesta)))
        .collect();
    azar.barajar(&mut c);
    let largo = t.respuesta.chars().count();
    c.sort_by_key(|o| o.respuesta.chars().count().abs_diff(largo));
    c.iter().take(3).map(|o| o.respuesta.clone()).collect()
}

pub fn generar(t: &[Tarjeta], o: &Opciones) -> Vec<Pregunta> {
    use TipoPregunta::*;
    let mut azar = Azar(o.semilla);
    let mut elegidas: Vec<&Tarjeta> = t.iter().collect();
    azar.barajar(&mut elegidas);
    elegidas.truncate(o.n);
    elegidas
        .into_iter()
        .enumerate()
        .map(|(i, c)| {
            let mut tipo = o.tipos.get(i % o.tipos.len().max(1)).copied().unwrap_or(Corta);
            let (mut opciones, mut correcta) = (Vec::new(), None);
            if matches!(tipo, Test | VerdaderoFalso) {
                let mut d = distractores(c, t, &mut azar);
                if tipo == Test && d.len() == 3 {
                    let pos = azar.hasta(4);
                    d.insert(pos, c.respuesta.clone());
                    (opciones, correcta) = (d, Some(pos));
                } else if tipo == VerdaderoFalso && !d.is_empty() {
                    let cierto = azar.hasta(2) == 0;
                    opciones = vec![if cierto { c.respuesta.clone() } else { d.swap_remove(0) }];
                    correcta = Some(usize::from(!cierto));
                } else {
                    tipo = Corta; // sin distractores suficientes
                }
            }
            Pregunta {
                tipo,
                enunciado: c.pregunta.clone(),
                opciones,
                correcta,
                respuesta: c.respuesta.clone(),
                tarjeta: c.id.clone(),
                nota: c.nota.clone(),
                linea: c.linea,
            }
        })
        .collect()
}

/// `penalizacion`: fracción que resta un fallo en test y verdadero/falso.
pub fn corregir(p: &[Pregunta], r: &[Respuesta], penalizacion: f64) -> Resultado {
    let puntos: Vec<f64> = p
        .iter()
        .enumerate()
        .map(|(i, q)| {
            let r = r.get(i).cloned().unwrap_or_default();
            let propios = r.puntos.map(|x| x.clamp(0.0, 1.0));
            match q.tipo {
                TipoPregunta::Test | TipoPregunta::VerdaderoFalso => match r.opcion {
                    None => 0.0,
                    Some(o) if Some(o) == q.correcta => 1.0,
                    Some(_) => -penalizacion.clamp(0.0, 1.0),
                },
                TipoPregunta::Corta => propios.unwrap_or_else(|| {
                    let dada = normalizar(&r.texto);
                    // Las tablas responden "Cabecera: valor": vale el valor solo.
                    let valor = q.respuesta.split_once(": ").filter(|(c, v)| c.split_whitespace().count() <= 3 && !v.contains('\n'));
                    f64::from(!dada.is_empty() && (dada == normalizar(&q.respuesta) || valor.is_some_and(|(_, v)| dada == normalizar(v))))
                }),
                TipoPregunta::Desarrollo => propios.unwrap_or(0.0),
            }
        })
        .collect();
    let suma: f64 = puntos.iter().sum();
    let nota = if p.is_empty() { 0.0 } else { (suma * 10.0 / p.len() as f64).max(0.0) };
    Resultado { nota, puntos, aviso: None }
}

#[derive(Serialize, Deserialize)]
struct Historial {
    version: u32,
    examenes: Vec<ResumenExamen>,
}

static CERROJO: Mutex<()> = Mutex::new(());

pub fn historial(v: &Vault) -> Result<Vec<ResumenExamen>, String> {
    let h: Option<Historial> = leer_json(v, "examenes.json", "examenes.json no válido; no se sobrescribe")?;
    Ok(h.map_or_else(Vec::new, |h| h.examenes))
}

/// Corrige y apunta el resultado; si no se puede apuntar, la nota se devuelve igual.
pub fn terminar(v: &Vault, ambito: Ambito, p: &[Pregunta], r: &[Respuesta], penalizacion: f64, segundos: u32) -> Resultado {
    let mut res = corregir(p, r, penalizacion);
    let fecha = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs() as i64);
    let resumen = ResumenExamen { fecha, nota: res.nota, preguntas: p.len(), segundos, ambito };
    let _guard = CERROJO.lock().unwrap_or_else(|e| e.into_inner());
    res.aviso = historial(v)
        .and_then(|mut examenes| {
            examenes.push(resumen);
            escribir_json(v, "examenes.json", &Historial { version: 1, examenes })
        })
        .err();
    res
}

#[cfg(test)]
mod tests {
    use super::{TipoPregunta::*, *};
    use crate::{cards::extraer, testutil::Tmp};

    fn tarjetas() -> Vec<Tarjeta> {
        extraer("a :: alfa\nb :: beta\nc :: gamma\nd :: delta\ne :: épsilon", "n.md")
    }

    #[test]
    fn determinista_y_bien_formado() {
        let o = Opciones { n: 4, tipos: vec![Test, VerdaderoFalso, Corta, Desarrollo], semilla: 7 };
        let a = generar(&tarjetas(), &o);
        let json = |p: &[Pregunta]| serde_json::to_string(p).unwrap();
        assert_eq!(json(&a), json(&generar(&tarjetas(), &o)));
        assert_eq!(a.iter().map(|p| p.tipo).collect::<Vec<_>>(), o.tipos);
        assert_eq!(a[0].opciones.len(), 4);
        assert_eq!(a[0].opciones[a[0].correcta.unwrap()], a[0].respuesta);
        assert_eq!(a[1].correcta == Some(0), a[1].opciones[0] == a[1].respuesta);
        // Con menos de 3 distractores, el test pasa a respuesta corta.
        let pocas = generar(&tarjetas()[..3], &Opciones { n: 9, tipos: vec![Test], semilla: 1 });
        assert!(pocas.len() == 3 && pocas.iter().all(|p| p.tipo == Corta && p.opciones.is_empty()));
    }

    #[test]
    fn correccion_y_penalizacion() {
        let p = generar(&tarjetas(), &Opciones { n: 4, tipos: vec![Test, Test, Corta, Desarrollo], semilla: 3 });
        let bien = p[0].correcta.unwrap();
        let r = |opcion, texto: &str, puntos| Respuesta { opcion, texto: texto.into(), puntos };
        let resp = [
            r(Some(bien), "", None),
            r(Some((p[1].correcta.unwrap() + 1) % 4), "", None),
            r(None, &format!(" {}! ", p[2].respuesta.to_uppercase()), None),
            r(None, "algo", Some(0.5)),
        ];
        let res = corregir(&p, &resp, 0.5);
        assert_eq!(res.puntos, [1.0, -0.5, 1.0, 0.5]);
        assert_eq!(res.nota, 5.0);
        assert_eq!(corregir(&p, &[], 0.5).nota, 0.0);
        let mal = [r(None, "", None), r(Some(9), "", None)];
        assert_eq!(corregir(&p[..2], &mal, 1.0).nota, 0.0, "nunca negativa");
    }

    #[test]
    fn historial_y_corrupto() {
        let t = Tmp::new();
        let v = Vault::open(t.path().to_str().unwrap()).unwrap();
        assert!(historial(&v).unwrap().is_empty());
        assert!(terminar(&v, Ambito::Boveda, &[], &[], 0.0, 5).aviso.is_none());
        assert_eq!(historial(&v).unwrap()[0].segundos, 5);
        let f = t.file(".nuedu/examenes.json", "{roto");
        assert!(terminar(&v, Ambito::Boveda, &[], &[], 0.0, 5).aviso.is_some());
        assert_eq!(std::fs::read_to_string(f).unwrap(), "{roto");
    }

    #[test]
    fn corta_acepta_el_valor_de_una_tabla_sin_su_cabecera() {
        let o = Opciones { n: 1, tipos: vec![Corta], semilla: 1 };
        let mut p = generar(&tarjetas(), &o);
        p[0].respuesta = "Función: ADN".into();
        let r = [Respuesta { opcion: None, texto: "adn".into(), puntos: None }];
        assert_eq!(corregir(&p, &r, 0.0).nota, 10.0);
    }
}
