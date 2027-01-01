//! Recorte de Windows (`ms-screenclip:`), que deja la imagen en el portapapeles, y OCR de WinRT.
use crate::Texto;
use std::process::Command;
use std::time::{Duration, Instant};
use windows::ApplicationModel::DataTransfer::{Clipboard, StandardDataFormats};
use windows::Globalization::Language;
use windows::Graphics::Imaging::BitmapDecoder;
use windows::Media::Ocr::OcrEngine;
use windows::Storage::Streams::{
    DataReader, DataWriter, IRandomAccessStream, IRandomAccessStreamWithContentType, InMemoryRandomAccessStream,
};
use windows::core::{HSTRING, Interface, Result as WinResult};

const SIN_CAPTURA: &str = "No se pudo capturar la pantalla";
const FALLO_OCR: &str = "No se pudo leer el texto de la imagen";

pub fn capturar_y_leer(idiomas: &[&str]) -> Result<Option<Texto>, String> {
    // Se compara con la imagen que ya hubiera, para no vaciar el portapapeles si se cancela.
    let antes = imagen().ok().and_then(|s| bytes(&s).ok());
    Command::new("explorer")
        .arg("ms-screenclip:")
        .spawn()
        .map_err(|_| SIN_CAPTURA.to_string())?;
    // shortcut: el recorte no avisa al cancelar; se abandona a los 60 s.
    let limite = Instant::now() + Duration::from_secs(60);
    while Instant::now() < limite {
        std::thread::sleep(Duration::from_millis(300));
        let Ok(flujo) = imagen() else { continue };
        let Ok(ahora) = bytes(&flujo) else { continue };
        if antes.as_ref() != Some(&ahora) {
            return imagen()
                .and_then(|s| leer(&s.cast()?, idiomas))
                .map(Some)
                .map_err(|_| FALLO_OCR.to_string());
        }
    }
    Ok(None)
}

fn imagen() -> WinResult<IRandomAccessStreamWithContentType> {
    let datos = Clipboard::GetContent()?;
    // Falla si no hay imagen.
    datos.Contains(&StandardDataFormats::Bitmap()?)?;
    datos.GetBitmapAsync()?.join()?.OpenReadAsync()?.join()
}

fn bytes(flujo: &IRandomAccessStreamWithContentType) -> WinResult<Vec<u8>> {
    let n = flujo.Size()? as u32;
    let lector = DataReader::CreateDataReader(&flujo.GetInputStreamAt(0)?)?;
    lector.LoadAsync(n)?.join()?;
    let mut out = vec![0; n as usize];
    lector.ReadBytes(&mut out)?;
    Ok(out)
}

pub fn leer_imagen(png: &[u8], idiomas: &[&str]) -> Result<Texto, String> {
    let leido = || -> WinResult<Texto> {
        let flujo = InMemoryRandomAccessStream::new()?;
        let escritor = DataWriter::CreateDataWriter(&flujo)?;
        escritor.WriteBytes(png)?;
        escritor.StoreAsync()?.join()?;
        escritor.DetachStream()?;
        flujo.Seek(0)?;
        leer(&flujo.cast()?, idiomas)
    };
    // El aviso del recorte habla del portapapeles: aquí no aplica.
    leido().map(|t| Texto { aviso: None, ..t }).map_err(|_| FALLO_OCR.to_string())
}

fn leer(flujo: &IRandomAccessStream, idiomas: &[&str]) -> WinResult<Texto> {
    let mapa = BitmapDecoder::CreateAsync(flujo)?.join()?.GetSoftwareBitmapAsync()?.join()?;
    let mut motor = None;
    let mut espanol = false;
    for idioma in idiomas {
        let tag = if *idioma == "spa" { "es" } else { "en" };
        let lengua = Language::CreateLanguage(&HSTRING::from(tag))?;
        if OcrEngine::IsLanguageSupported(&lengua)? {
            espanol = *idioma == "spa";
            motor = Some(OcrEngine::TryCreateFromLanguage(&lengua)?);
            break;
        }
    }
    let motor = match motor {
        Some(m) => m,
        None => OcrEngine::TryCreateFromUserProfileLanguages()?,
    };
    let mut lineas = Vec::new();
    for linea in motor.RecognizeAsync(&mapa)?.join()?.Lines()? {
        lineas.push(linea.Text()?.to_string_lossy());
    }
    let mut aviso = "El recorte sustituyó el contenido del portapapeles".to_string();
    if idiomas.contains(&"spa") && !espanol {
        aviso = "Falta el OCR en español de Windows; el recorte sustituyó el portapapeles".into();
    }
    Ok(Texto {
        texto: lineas.join("\n"),
        aviso: Some(aviso),
    })
}
