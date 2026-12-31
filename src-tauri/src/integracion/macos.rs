//! Servicios de macOS (declarados en `Info.plist`): texto y archivos desde cualquier app.
//! Experimental: solo se compila en un Mac.
use objc2::{ClassType, MainThreadMarker, define_class, msg_send, rc::Retained, runtime::AnyObject};
use objc2_app_kit::{NSApplication, NSPasteboard, NSPasteboardTypeFileURL, NSPasteboardTypeString};
use objc2_foundation::{NSObject, NSString};
use tauri::{AppHandle, Url};

use super::{Integracion, atajo};
use crate::entrada::{self, Entrada};

static APP: std::sync::OnceLock<AppHandle> = std::sync::OnceLock::new();

define_class!(
    #[unsafe(super(NSObject))]
    #[name = "NueduServicios"]
    struct Servicios;

    impl Servicios {
        #[unsafe(method(guardarEnNuedu:userData:error:))]
        fn guardar(&self, pb: &NSPasteboard, _datos: Option<&NSString>, _error: *mut *mut NSString) {
            let Some(app) = APP.get() else { return };
            let tipo_url = unsafe { NSPasteboardTypeFileURL };
            let rutas: Vec<String> = pb
                .pasteboardItems()
                .map(|items| {
                    items
                        .iter()
                        .filter_map(|i| i.stringForType(tipo_url))
                        .filter_map(|s| Url::parse(&s.to_string()).ok()?.to_file_path().ok())
                        .map(|p| p.to_string_lossy().into_owned())
                        .collect()
                })
                .unwrap_or_default();
            let entrada = if !rutas.is_empty() {
                Entrada::GuardarArchivos { rutas }
            } else {
                let Some(texto) = pb.stringForType(unsafe { NSPasteboardTypeString }) else { return };
                Entrada::GuardarTexto { texto: texto.to_string(), titulo: String::new(), fuente: String::new() }
            };
            entrada::enfocar(app);
            entrada::recibir(app, vec![entrada]);
        }
    }
);

pub(crate) fn estado(app: &AppHandle) -> Result<Vec<Integracion>, String> {
    Ok(vec![atajo::estado(app)])
}

pub(crate) fn poner(app: &AppHandle, id: &str, activa: bool) -> Result<(), String> {
    match id {
        "atajo" => atajo::poner(app, activa),
        _ => Err("Integración desconocida".into()),
    }
}

pub(crate) fn iniciar(app: &AppHandle) {
    atajo::iniciar(app);
    let Some(mtm) = MainThreadMarker::new() else { return };
    let _ = APP.set(app.clone());
    let servicios: Retained<Servicios> = unsafe { msg_send![Servicios::class(), new] };
    let proveedor: &AnyObject = &servicios;
    unsafe { NSApplication::sharedApplication(mtm).setServicesProvider(Some(proveedor)) };
    // AppKit no retiene al proveedor: vive lo que la aplicación.
    std::mem::forget(servicios);
}
