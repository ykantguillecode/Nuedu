//! Presión del lápiz por GDK: WebKitGTK no la entrega a la página.
//! Con `NUEDU_LAPIZ=1` se registra en la consola cada evento del puntero.
use std::cell::Cell;

use gtk::{gdk, glib::Propagation, prelude::*};
use serde::Serialize;
use tauri::Emitter as _;

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
struct Lapiz {
    presion: Option<f64>,
    borrador: bool,
}

fn lectura(presion: Option<f64>, origen: gdk::InputSource) -> Lapiz {
    let lapiz = matches!(origen, gdk::InputSource::Pen | gdk::InputSource::Eraser);
    Lapiz {
        presion: presion.filter(|_| lapiz).map(|p| (p.clamp(0.0, 1.0) * 1000.0).round() / 1000.0),
        borrador: origen == gdk::InputSource::Eraser,
    }
}

pub(crate) fn conectar(window: &tauri::WebviewWindow) -> tauri::Result<()> {
    let destino = window.clone();
    let depurar = std::env::var_os("NUEDU_LAPIZ").is_some();
    window.with_webview(move |w| {
        let ultima = Cell::new(lectura(None, gdk::InputSource::Mouse));
        w.inner().connect_event(move |_, ev| {
            use gdk::EventType::{ButtonPress, ButtonRelease, MotionNotify};
            if matches!(ev.event_type(), MotionNotify | ButtonPress | ButtonRelease)
                && let Some(dispositivo) = ev.source_device()
            {
                let presion = ev.axis(gdk::AxisUse::Pressure);
                if depurar {
                    eprintln!(
                        "lapiz: {:?} t={}ms origen={:?} presion={presion:?} dispositivo={:?}",
                        ev.event_type(), ev.time(), dispositivo.source(), dispositivo.name(),
                    );
                }
                let nueva = lectura(presion, dispositivo.source());
                if ultima.replace(nueva) != nueva {
                    let _ = destino.emit("lapiz", nueva);
                }
            }
            Propagation::Proceed
        });
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn solo_el_lapiz_da_presion() {
        assert_eq!(lectura(Some(0.12345), gdk::InputSource::Pen), Lapiz { presion: Some(0.123), borrador: false });
        assert_eq!(lectura(Some(2.0), gdk::InputSource::Eraser), Lapiz { presion: Some(1.0), borrador: true });
        assert_eq!(lectura(Some(0.7), gdk::InputSource::Mouse), Lapiz { presion: None, borrador: false });
    }
}
