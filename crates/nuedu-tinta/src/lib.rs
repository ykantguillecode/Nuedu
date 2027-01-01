//! Trazo a mano: suavizado, simplificación y contorno SVG de grosor variable.
//!
//! Portado de rnote-compose 0.15.0 (rev. cc487bb), © The Rnote Authors, GPL-3.0-or-later.
//! Modificado en 2027 para Nuedu.
use std::fmt::Write as _;

use ink_stroke_modeler_rs::{
    ModelerInput, ModelerInputEventType as Evento, ModelerParams, ModelerResult, StrokeModeler,
    error::{ElementError, ModelerError},
};
use serde::Serialize;

/// x, y, presión 0..1, segundos desde el inicio.
pub type Entrada = [f64; 4];
/// x, y, presión.
pub type Punto = [f64; 3];

#[derive(Serialize)]
pub struct Trazado {
    pub puntos: Vec<Punto>,
    pub d: String,
}

/// Sin estado: recibe cada vez el trazo entero.
pub fn trazar(entradas: &[Entrada], grosor: f64, fin: bool) -> Trazado {
    let puntos = simplificar(&modelar(entradas, fin), grosor, 0.1);
    let d = contorno(&puntos, grosor);
    Trazado { puntos, d }
}

fn modelar(entradas: &[Entrada], fin: bool) -> Vec<Punto> {
    // Los valores de rnote.
    let params = ModelerParams {
        sampling_min_output_rate: 120.0,
        sampling_end_of_stroke_stopping_distance: 0.01,
        sampling_end_of_stroke_max_iterations: 20,
        sampling_max_outputs_per_call: 200,
        stylus_state_modeler_max_input_samples: 20,
        ..ModelerParams::suggested()
    };
    let punto = |r: ModelerResult| [r.pos.0, r.pos.1, r.pressure.clamp(0.0, 1.0)];
    let entrada = |&[x, y, p, t]: &Entrada, event_type| ModelerInput { event_type, pos: (x, y), time: t, pressure: p };
    let mut m = StrokeModeler::default();
    let mut salida = Vec::new();
    for (i, e) in entradas.iter().enumerate() {
        let evento = match i {
            0 => {
                m.reset_w_params(params).expect("parámetros fijos válidos");
                Evento::Down
            }
            _ if fin && i == entradas.len() - 1 => Evento::Up,
            _ => Evento::Move,
        };
        match m.update(entrada(e, evento)) {
            Ok(r) => salida.extend(r.into_iter().map(punto)),
            // Pausa larga: se llega hasta la última entrada (sin ella se recorta la esquina) y se empieza otra vez.
            Err(ModelerError::Element { src: ElementError::TooFarApart }) => {
                let [x, y, p, _] = entradas[i - 1];
                salida.push([x, y, p]);
                m.reset_w_params(params).expect("parámetros fijos válidos");
                salida.extend(m.update(entrada(e, Evento::Down)).unwrap_or_default().into_iter().map(punto));
            }
            // Duplicados y tiempos hacia atrás se ignoran.
            Err(_) => {}
        }
    }
    // Un toque: la única entrada hace de `Down` y de `Up`.
    if !fin {
        salida.extend(m.predict().unwrap_or_default().into_iter().map(punto));
    }
    salida
}

/// Ramer-Douglas-Peucker iterativo sobre (x, y, presión × grosor).
fn simplificar(puntos: &[Punto], grosor: f64, tolerancia: f64) -> Vec<Punto> {
    if puntos.len() < 3 {
        return puntos.to_vec();
    }
    let v = |p: &Punto| [p[0], p[1], p[2] * grosor];
    let mut queda = vec![false; puntos.len()];
    queda[0] = true;
    queda[puntos.len() - 1] = true;
    let mut pila = vec![(0, puntos.len() - 1)];
    while let Some((a, b)) = pila.pop() {
        let (pa, pb) = (v(&puntos[a]), v(&puntos[b]));
        let d: [f64; 3] = std::array::from_fn(|j| pb[j] - pa[j]);
        let l2: f64 = d.iter().map(|x| x * x).sum();
        let (mut peor, mut k) = (tolerancia * tolerancia, 0);
        for (i, q) in puntos.iter().enumerate().take(b).skip(a + 1) {
            let q = v(q);
            let w: [f64; 3] = std::array::from_fn(|j| q[j] - pa[j]);
            let t = if l2 > 0.0 { (w.iter().zip(d).map(|(x, y)| x * y).sum::<f64>() / l2).clamp(0.0, 1.0) } else { 0.0 };
            let e: f64 = (0..3).map(|j| (w[j] - t * d[j]).powi(2)).sum();
            if e > peor {
                (peor, k) = (e, i);
            }
        }
        if k > 0 {
            queda[k] = true;
            pila.push((a, k));
            pila.push((k, b));
        }
    }
    puntos.iter().zip(queda).filter(|(_, q)| *q).map(|(p, _)| *p).collect()
}

/// Una cápsula por segmento, con radios `grosor*p/2`; un solo punto da un círculo.
pub fn contorno(puntos: &[Punto], grosor: f64) -> String {
    let f = |v: f64| (v * 100.0).round() / 100.0;
    let mut d = String::new();
    for w in puntos.windows(2) {
        let (a, b) = (w[0], w[1]);
        let (dx, dy) = (b[0] - a[0], b[1] - a[1]);
        let l = dx.hypot(dy);
        if l == 0.0 {
            continue;
        }
        let (ox, oy) = (-dy / l, dx / l);
        let (ra, rb) = (grosor * a[2] / 2.0, grosor * b[2] / 2.0);
        let _ = write!(
            d,
            "M{} {}A{r} {r} 0 0 0 {} {}L{} {}A{s} {s} 0 0 0 {} {}Z",
            f(a[0] - ox * ra), f(a[1] - oy * ra), f(a[0] + ox * ra), f(a[1] + oy * ra),
            f(b[0] + ox * rb), f(b[1] + oy * rb), f(b[0] - ox * rb), f(b[1] - oy * rb),
            r = f(ra), s = f(rb),
        );
    }
    if d.is_empty()
        && let Some(&[x, y, p]) = puntos.first()
    {
        let r = grosor * p / 2.0;
        let _ = write!(d, "M{} {y}A{r} {r} 0 1 0 {} {y}A{r} {r} 0 1 0 {} {y}Z", f(x - r), f(x + r), f(x - r), y = f(y), r = f(r));
    }
    d
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Recta horizontal a 240 Hz, 1 px por muestra.
    fn recta(n: usize, p: f64) -> Vec<Entrada> {
        (0..n).map(|i| [i as f64, 10.0, p, i as f64 / 240.0]).collect()
    }

    fn sin_nan(t: &Trazado) {
        assert!(!t.d.contains("NaN") && !t.d.contains("inf"), "{}", t.d);
    }

    #[test]
    fn toque_y_vacio() {
        let t = trazar(&[[5.0, 5.0, 0.5, 0.0]], 4.0, true);
        assert_eq!(t.d, "M4 5A1 1 0 1 0 6 5A1 1 0 1 0 4 5Z");
        let vacio = trazar(&[], 4.0, true);
        assert!(vacio.puntos.is_empty() && vacio.d.is_empty());
    }

    #[test]
    fn recta_en_dos_puntos() {
        let t = trazar(&recta(240, 0.5), 4.0, true);
        assert_eq!(t.puntos.len(), 2, "{:?}", t.puntos);
        sin_nan(&t);
    }

    #[test]
    fn llega_al_final() {
        let lenta: Vec<Entrada> = (0..60).map(|i| [i as f64 * 0.2, 0.0, 0.5, i as f64 / 60.0]).collect();
        let fin = trazar(&lenta, 4.0, true).puntos.pop().unwrap();
        assert!((fin[0] - 11.8).abs() < 0.1 && fin[1].abs() < 0.1, "{fin:?}");
    }

    #[test]
    fn grosor_proporcional_a_la_presion() {
        assert_eq!(contorno(&[[0.0, 0.0, 0.5]], 8.0), "M-2 0A2 2 0 1 0 2 0A2 2 0 1 0 -2 0Z");
        assert_eq!(contorno(&[[0.0, 0.0, 0.5], [10.0, 0.0, 1.0]], 8.0), "M0 -2A2 2 0 0 0 0 2L10 4A4 4 0 0 0 10 -4Z");
    }

    #[test]
    fn pausa_conserva_la_esquina() {
        let mut e: Vec<Entrada> = (0..=20).map(|i| [i as f64 * 5.0, 0.0, 0.5, i as f64 / 60.0]).collect();
        e.extend((1..=20).map(|i| [100.0, i as f64 * 5.0, 0.5, 3.0 + i as f64 / 60.0]));
        let t = trazar(&e, 4.0, true);
        assert!(t.puntos.iter().any(|p| (p[0] - 100.0).abs() < 0.5 && p[1].abs() < 0.5), "{:?}", t.puntos);
        sin_nan(&t);
    }

    #[test]
    fn duplicados_y_tiempo_hacia_atras() {
        let mut e = recta(20, 0.5);
        e.insert(5, e[4]);
        e.insert(10, [3.0, 3.0, 0.5, 0.0]);
        e.push(*e.last().unwrap());
        for fin in [false, true] {
            let t = trazar(&e, 4.0, fin);
            assert!(!t.puntos.is_empty());
            sin_nan(&t);
        }
    }
}
