//! Servidor local de audio y vídeo (Linux): WebKitGTK no reproduce medios desde un esquema propio.
//! Solo escucha en 127.0.0.1, exige un token aleatorio en la ruta y solo sirve medios de la bóveda.
use std::{
    fs::File,
    io::{self, BufRead, BufReader, Read, Seek, SeekFrom, Write},
    net::{Ipv4Addr, TcpListener, TcpStream},
    path::Path,
    sync::Arc,
    thread,
    time::Duration,
};

use nuedu_core::vault::{Vault, percent_decode};

/// Bóveda abierta en el momento de cada petición.
type Boveda = Arc<dyn Fn() -> Option<Vault> + Send + Sync>;

pub struct Servidor {
    port: u16,
    token: String,
}

impl Servidor {
    pub fn iniciar(boveda: impl Fn() -> Option<Vault> + Send + Sync + 'static) -> Result<Self, String> {
        let mut bytes = [0u8; 16];
        File::open("/dev/urandom").and_then(|mut f| f.read_exact(&mut bytes)).map_err(|e| e.to_string())?;
        let token: String = bytes.iter().map(|b| format!("{b:02x}")).collect();
        let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).map_err(|e| e.to_string())?;
        let port = listener.local_addr().map_err(|e| e.to_string())?.port();
        let boveda: Boveda = Arc::new(boveda);
        let secreto = token.clone();
        thread::spawn(move || {
            for stream in listener.incoming().flatten() {
                let (boveda, token) = (boveda.clone(), secreto.clone());
                thread::spawn(move || {
                    let _ = atender(stream, port, &token, &boveda);
                });
            }
        });
        Ok(Servidor { port, token })
    }

    /// `rel`: ruta relativa a la bóveda.
    pub fn url(&self, rel: &str) -> String {
        let path: String = rel
            .bytes()
            .map(|b| match b {
                b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'.' | b'_' | b'~' | b'/' => (b as char).to_string(),
                _ => format!("%{b:02X}"),
            })
            .collect();
        format!("http://127.0.0.1:{}/{}/{path}", self.port, self.token)
    }
}

fn mime(path: &Path) -> Option<&'static str> {
    Some(match path.extension()?.to_str()?.to_ascii_lowercase().as_str() {
        "mp4" | "m4v" => "video/mp4",
        "webm" => "video/webm",
        "ogv" => "video/ogg",
        "mov" => "video/quicktime",
        "mkv" => "video/x-matroska",
        "mp3" => "audio/mpeg",
        "m4a" => "audio/mp4",
        "aac" => "audio/aac",
        "ogg" | "oga" | "opus" => "audio/ogg",
        "wav" => "audio/wav",
        "flac" => "audio/flac",
        "weba" => "audio/webm",
        _ => return None,
    })
}

/// `Range` de un solo tramo como (primero, último) incluidos; None si no se puede satisfacer.
fn rango(value: &str, len: u64) -> Option<(u64, u64)> {
    let (a, b) = value.strip_prefix("bytes=")?.split_once('-')?;
    let last = len.checked_sub(1)?;
    let (start, end) = if a.is_empty() {
        let n: u64 = b.parse().ok().filter(|n| *n > 0)?;
        (len.saturating_sub(n), last)
    } else {
        let end = if b.is_empty() { last } else { b.parse::<u64>().ok()?.min(last) };
        (a.parse().ok()?, end)
    };
    (start <= end).then_some((start, end))
}

fn responder(out: &mut TcpStream, status: &str, headers: &str) -> io::Result<()> {
    write!(out, "HTTP/1.1 {status}\r\n{headers}Connection: close\r\n\r\n")
}

fn atender(mut stream: TcpStream, port: u16, token: &str, boveda: &Boveda) -> io::Result<()> {
    stream.set_read_timeout(Some(Duration::from_secs(10)))?;
    let mut lines = BufReader::new((&stream).take(8192)).lines();
    let request = lines.next().transpose()?.unwrap_or_default();
    let (mut host, mut range) = (String::new(), None);
    for line in lines {
        let line = line?;
        if line.is_empty() {
            break;
        }
        if let Some((name, value)) = line.split_once(':') {
            if name.eq_ignore_ascii_case("host") {
                host = value.trim().to_string();
            } else if name.eq_ignore_ascii_case("range") {
                range = Some(value.trim().to_string());
            }
        }
    }
    let mut parts = request.split(' ');
    let (method, target) = (parts.next().unwrap_or_default(), parts.next().unwrap_or_default());
    let vacio = "Content-Length: 0\r\n";
    if method != "GET" && method != "HEAD" {
        return responder(&mut stream, "405 Method Not Allowed", vacio);
    }
    let path = target.strip_prefix('/').and_then(|t| t.split_once('/')).filter(|(t, _)| *t == token);
    let Some((_, path)) = path.filter(|_| host == format!("127.0.0.1:{port}")) else {
        return responder(&mut stream, "403 Forbidden", vacio);
    };
    // `resolve` en cada petición: nada fuera de la bóveda abierta, tampoco por enlaces.
    let file = percent_decode(path).ok().and_then(|p| {
        let full = boveda()?.resolve(&p).ok()?;
        let kind = mime(&full)?;
        let file = File::open(&full).ok()?;
        let meta = file.metadata().ok().filter(|m| m.is_file())?;
        Some((file, meta.len(), kind))
    });
    let Some((mut file, len, kind)) = file else {
        return responder(&mut stream, "404 Not Found", vacio);
    };
    let (status, start, count, extra) = match range {
        None => ("200 OK", 0, len, String::new()),
        Some(r) => match rango(&r, len) {
            Some((a, b)) => ("206 Partial Content", a, b - a + 1, format!("Content-Range: bytes {a}-{b}/{len}\r\n")),
            None => {
                let headers = format!("Content-Range: bytes */{len}\r\n{vacio}");
                return responder(&mut stream, "416 Range Not Satisfiable", &headers);
            }
        },
    };
    let headers = format!("Content-Type: {kind}\r\nAccept-Ranges: bytes\r\nContent-Length: {count}\r\n{extra}");
    responder(&mut stream, status, &headers)?;
    if method == "GET" {
        file.seek(SeekFrom::Start(start))?;
        io::copy(&mut file.take(count), &mut stream)?;
    }
    Ok(())
}

#[cfg(all(test, target_os = "linux"))]
mod tests {
    use super::*;

    #[test]
    fn sirve_tramos_solo_con_token_y_dentro_de_la_boveda() {
        let dir = std::env::temp_dir().join(format!("nuedu-media-{}", std::process::id()));
        std::fs::create_dir_all(dir.join("b")).unwrap();
        std::fs::write(dir.join("b/un vídeo.mp4"), "0123456789").unwrap();
        std::fs::write(dir.join("b/nota.md"), "secreto").unwrap();
        std::fs::write(dir.join("fuera.mp4"), "secreto").unwrap();
        let v = Vault::open(dir.join("b").to_str().unwrap()).unwrap();
        let s = Servidor::iniciar(move || Some(v.clone())).unwrap();
        let host = format!("127.0.0.1:{}", s.port);
        let pedir = |url: &str, host: &str, extra: &str| {
            let path = url.split_once(&format!(":{}", s.port)).unwrap().1;
            let mut c = TcpStream::connect((Ipv4Addr::LOCALHOST, s.port)).unwrap();
            write!(c, "GET {path} HTTP/1.1\r\nHost: {host}\r\n{extra}\r\n").unwrap();
            let mut out = String::new();
            c.read_to_string(&mut out).unwrap();
            out
        };
        let url = s.url("un vídeo.mp4");
        let all = pedir(&url, &host, "");
        assert!(all.starts_with("HTTP/1.1 200") && all.ends_with("0123456789"), "{all}");
        let part = pedir(&url, &host, "Range: bytes=2-4\r\n");
        assert!(part.contains("206") && part.contains("Content-Range: bytes 2-4/10") && part.ends_with("\r\n234"));
        assert!(pedir(&url, &host, "Range: bytes=7-\r\n").ends_with("\r\n789"));
        assert!(pedir(&url, &host, "Range: bytes=-2\r\n").ends_with("\r\n89"));
        assert!(pedir(&url, &host, "Range: bytes=20-\r\n").starts_with("HTTP/1.1 416"));
        assert!(pedir(&url, &host, "Range: bytes=x\r\n").starts_with("HTTP/1.1 416"));
        assert!(pedir(&url.replace(&s.token, "malo"), &host, "").starts_with("HTTP/1.1 403"));
        assert!(pedir(&url, "evil.example", "").starts_with("HTTP/1.1 403"));
        for fuera in ["../fuera.mp4", "..%2Ffuera.mp4", "nota.md"] {
            let r = pedir(&format!("{}{fuera}", s.url("")), &host, "");
            assert!(r.starts_with("HTTP/1.1 404"), "{fuera}: {r}");
        }
        std::fs::remove_dir_all(dir).unwrap();
    }
}
