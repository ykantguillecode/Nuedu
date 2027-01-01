//! Lectura de manuscrito con un modelo de visión local: API compatible con OpenAI (Ollama, llama.cpp…).
//! Solo en este equipo: sin nube.
use base64::Engine;
use serde_json::{Value, json};
use std::time::Duration;
use ureq::http::Uri;

const ILEGIBLE: &str = "El modelo respondió algo que no se entiende";
const PETICION: &str = "Transcribe la letra manuscrita de la imagen a Markdown. Escribe las fórmulas en LaTeX \
entre $ (en línea) o $$ (en bloque). Conserva el idioma original, no traduzcas y no inventes nada: \
lo que no se lea, márcalo como [?]. Responde solo con la transcripción.";

/// La base debe apuntar a este equipo.
fn local(base: &str) -> Result<&str, String> {
    let base = base.trim().trim_end_matches('/');
    let uri: Option<Uri> = base.parse().ok();
    let valida = uri.is_some_and(|u| {
        u.scheme_str() == Some("http")
            && matches!(u.host(), Some("localhost" | "127.0.0.1" | "[::1]"))
            && u.authority().is_some_and(|a| !a.as_str().contains('@'))
    });
    if valida { Ok(base) } else { Err("El modelo de visión tiene que estar en este equipo (http://localhost o 127.0.0.1)".into()) }
}

/// Sin redirecciones ni proxy del entorno: la imagen no puede salir del equipo.
fn agente(limite: Duration) -> ureq::Agent {
    ureq::Agent::config_builder()
        .max_redirects(0)
        .proxy(None)
        .http_status_as_error(false)
        .timeout_connect(Some(Duration::from_secs(5)))
        .timeout_global(Some(limite))
        .build()
        .into()
}

fn respuesta(r: Result<ureq::http::Response<ureq::Body>, ureq::Error>) -> Result<Value, String> {
    let mut r = r.map_err(|_| "No responde el servidor del modelo de visión".to_string())?;
    if !r.status().is_success() {
        return Err("El servidor del modelo de visión rechazó la petición; revisa la dirección y el modelo".into());
    }
    let texto = r.body_mut().read_to_string().map_err(|_| ILEGIBLE.to_string())?;
    serde_json::from_str(&texto).map_err(|_| ILEGIBLE.to_string())
}

/// Nombres de los modelos que ofrece el servidor.
pub fn modelos(base: &str) -> Result<Vec<String>, String> {
    let url = format!("{}/models", local(base)?);
    let v = respuesta(agente(Duration::from_secs(10)).get(&url).call())?;
    let lista = v["data"].as_array().ok_or_else(|| ILEGIBLE.to_string())?;
    Ok(lista.iter().filter_map(|m| m["id"].as_str().map(str::to_string)).collect())
}

pub fn transcribir(base: &str, modelo: &str, png: &[u8]) -> Result<String, String> {
    let url = format!("{}/chat/completions", local(base)?);
    let imagen = format!("data:image/png;base64,{}", base64::engine::general_purpose::STANDARD.encode(png));
    let cuerpo = json!({
        "model": modelo,
        "temperature": 0,
        "messages": [{ "role": "user", "content": [
            { "type": "text", "text": PETICION },
            { "type": "image_url", "image_url": { "url": imagen } },
        ] }],
    });
    // En CPU una página puede tardar minutos.
    let r = agente(Duration::from_secs(600))
        .post(&url)
        .content_type("application/json")
        .send(cuerpo.to_string());
    let v = respuesta(r)?;
    let texto = v["choices"][0]["message"]["content"].as_str().ok_or_else(|| ILEGIBLE.to_string())?;
    let texto = sin_valla(texto.trim());
    if texto.is_empty() {
        return Err("El modelo no devolvió texto".into());
    }
    Ok(texto.to_string())
}

/// Algunos modelos envuelven toda la respuesta en un bloque ```markdown.
fn sin_valla(t: &str) -> &str {
    ["```markdown\n", "```md\n", "```\n"]
        .iter()
        .find_map(|v| t.strip_prefix(v)?.strip_suffix("```"))
        .map_or(t, str::trim)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Read, Write};
    use std::net::TcpListener;
    use std::thread::JoinHandle;

    /// Atiende una petición con `respuesta` y devuelve lo recibido.
    fn falso(respuesta: String) -> (String, JoinHandle<String>) {
        let oyente = TcpListener::bind("127.0.0.1:0").unwrap();
        let base = format!("http://{}/v1", oyente.local_addr().unwrap());
        let hilo = std::thread::spawn(move || {
            let (mut s, _) = oyente.accept().unwrap();
            let mut pedido = Vec::new();
            let mut trozo = [0; 4096];
            loop {
                let n = s.read(&mut trozo).unwrap();
                pedido.extend_from_slice(&trozo[..n]);
                let texto = String::from_utf8_lossy(&pedido);
                let completo = texto.split_once("\r\n\r\n").is_some_and(|(cab, cuerpo)| {
                    let largo = cab.to_lowercase().lines().find_map(|l| l.strip_prefix("content-length:")?.trim().parse().ok());
                    cuerpo.len() >= largo.unwrap_or(0)
                });
                if n == 0 || completo {
                    break;
                }
            }
            s.write_all(respuesta.as_bytes()).unwrap();
            String::from_utf8_lossy(&pedido).into_owned()
        });
        (base, hilo)
    }

    fn ok(cuerpo: &str) -> String {
        format!("HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{cuerpo}", cuerpo.len())
    }

    #[test]
    fn transcribe_y_manda_la_imagen() {
        let (base, hilo) = falso(ok(r#"{"choices":[{"message":{"content":"```markdown\nSea $x^2$\n```"}}]}"#));
        assert_eq!(transcribir(&base, "m", b"png").unwrap(), "Sea $x^2$");
        let pedido = hilo.join().unwrap();
        assert!(pedido.starts_with("POST /v1/chat/completions "));
        assert!(pedido.contains("data:image/png;base64,cG5n"));
    }

    #[test]
    fn no_sigue_redirecciones() {
        let destino = TcpListener::bind("127.0.0.1:0").unwrap();
        destino.set_nonblocking(true).unwrap();
        let a = destino.local_addr().unwrap();
        for estado in ["302 Found", "307 Temporary Redirect"] {
            let (base, hilo) = falso(format!("HTTP/1.1 {estado}\r\nLocation: http://{a}/x\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"));
            assert!(transcribir(&base, "m", b"png").is_err());
            hilo.join().unwrap();
            assert!(destino.accept().is_err(), "siguió la redirección");
        }
    }

    #[test]
    fn solo_en_este_equipo() {
        for mala in [
            "http://example.com/v1", "https://127.0.0.1/v1", "http://127.0.0.1.example.com/v1",
            "http://127.0.0.1@example.com/v1", "http://192.168.1.2/v1", "http://0.0.0.0/v1", "localhost:11434", "",
        ] {
            assert!(local(mala).is_err(), "{mala}");
            assert!(transcribir(mala, "m", b"").is_err(), "{mala}");
        }
        for buena in ["http://localhost:11434/v1", "http://127.0.0.1/v1/", "http://[::1]:8080/v1"] {
            assert!(local(buena).is_ok(), "{buena}");
        }
    }

    #[test]
    fn respuestas_inservibles() {
        for r in [ok("no es json"), ok("{}"), ok(r#"{"choices":[{"message":{"content":"  "}}]}"#),
            "HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".into()]
        {
            let (base, hilo) = falso(r.clone());
            assert!(transcribir(&base, "m", b"png").is_err(), "{r}");
            hilo.join().unwrap();
        }
    }

    #[test]
    fn lista_modelos() {
        let (base, hilo) = falso(ok(r#"{"data":[{"id":"a"},{"id":"b"}]}"#));
        assert_eq!(modelos(&base).unwrap(), ["a", "b"]);
        hilo.join().unwrap();
    }
}
