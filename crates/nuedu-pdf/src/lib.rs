//! Extracción de texto de PDF y limpieza a Markdown.
pub mod viewer;

use pdfium_render::prelude::*;
use regex::Regex;
use std::{panic, path::Path};

fn con_pdf_extract(bytes: &[u8]) -> Result<String, String> {
    panic::catch_unwind(|| pdf_extract::extract_text_from_mem(bytes))
        .map_err(|_| "pánico en pdf-extract".to_string())?
        .map_err(|e| e.to_string())
}

fn con_pdfium(bytes: &[u8], lib_dir: &Path) -> Result<String, String> {
    panic::catch_unwind(|| -> Result<String, String> {
        let bindings = Pdfium::bind_to_library(
            Pdfium::pdfium_platform_library_name_at_path(lib_dir),
        )
        .or_else(|_| Pdfium::bind_to_system_library())
        .map_err(|e| e.to_string())?;
        let pdfium = Pdfium::new(bindings);
        let doc = pdfium
            .load_pdf_from_byte_slice(bytes, None)
            .map_err(|e| e.to_string())?;
        let mut out = String::new();
        for page in doc.pages().iter() {
            let texto = page.text().map_err(|e| e.to_string())?.all();
            out.push_str(&texto);
            out.push_str("\n\n");
        }
        Ok(out)
    })
    .map_err(|_| "pánico en pdfium".to_string())?
}

fn extraer_texto(bytes: Vec<u8>, lib_dir: &Path) -> Result<String, String> {
    let primero = con_pdf_extract(&bytes);
    match primero {
        Ok(t) if !t.trim().is_empty() => Ok(t),
        _ => con_pdfium(&bytes, lib_dir).and_then(|t| {
            if t.trim().is_empty() {
                Err("El PDF no contiene texto (¿es un escaneo?)".into())
            } else { Ok(t) }
        }),
    }
}
/// Texto de un PDF ya limpio; `lib_dir` es la carpeta de libpdfium.
pub fn pdf_a_markdown(bytes: Vec<u8>, lib_dir: &Path) -> Result<String, String> {
    let text = clean_text(&extraer_texto(bytes, lib_dir)?);
    if text.is_empty() {
        return Err("El PDF no contiene texto (¿es un escaneo?)".into());
    }
    Ok(text)
}

fn is_pua(c: char) -> bool {
    ('\u{E000}'..='\u{F8FF}').contains(&c)
}

fn parse_item(l: &str, numbered: &Regex) -> (bool, String) {
    let mut ch = l.chars();
    let first = ch.next().unwrap();
    let rest = ch.as_str();
    let ws_after = rest.starts_with(char::is_whitespace);
    let known_pua = matches!(first, '\u{F0B7}' | '\u{F0A7}' | '\u{F0D8}' | '\u{F076}' | '\u{F0FC}');
    let bullet = known_pua
        || (is_pua(first) && ws_after)
        || "•◦▪●○■□‣∙➢➔►".contains(first)
        || (matches!(first, '-' | '*' | '–' | '—' | '·') && ws_after);
    if bullet && !rest.trim().is_empty() {
        return (true, format!("- {}", rest.trim_start()));
    }
    if numbered.is_match(l) {
        return (true, l.to_string());
    }
    (false, l.to_string())
}

fn indent_of(line: &str) -> usize {
    line.chars()
        .take_while(|c| c.is_whitespace())
        .map(|c| if c == '\t' { 4 } else { 1 })
        .sum()
}

fn map_symbols(s: &str) -> String {
    s.chars()
        .map(|c| match c {
            '\u{F0F0}' | '\u{F0E8}' => '→', // flechas de Wingdings
            _ => c,
        })
        .collect()
}

fn clean_text(raw: &str) -> String {
    let text = raw.replace("\r\n", "\n").replace('\u{c}', "\n\n");
    let text = map_symbols(&text);
    let numbered = Regex::new(r"^\d{1,2}[.)]\s+\S").unwrap();
    let lines: Vec<&str> = text.lines().collect();

    let mut lens: Vec<usize> = lines
        .iter()
        .map(|l| l.trim().chars().count())
        .filter(|&n| n > 0)
        .collect();
    lens.sort_unstable();
    let p90 = lens.get(lens.len().saturating_sub(1) * 9 / 10).copied().unwrap_or(80);
    let threshold = (p90 * 3 / 4).max(40);

    let mut indents: Vec<usize> = lines
        .iter()
        .filter(|l| !l.trim().is_empty() && parse_item(l.trim(), &numbered).0)
        .map(|l| indent_of(l))
        .collect();
    indents.sort_unstable();
    indents.dedup();

    let mut blocks: Vec<(bool, String)> = Vec::new();
    let mut prev_long = false;
    let mut after_blank = false;
    for line in lines {
        let l = line.trim();
        if l.is_empty() {
            after_blank = true;
            continue;
        }
        let (is_item, body) = parse_item(l, &numbered);
        let body = if is_item {
            let level = indents.iter().position(|&i| i == indent_of(line)).unwrap_or(0);
            format!("{}{}", "  ".repeat(level), body)
        } else {
            body
        };

        let starts_lower = body.chars().next().is_some_and(|c| c.is_lowercase());
        let can_join = !is_item
            && blocks.last().is_some_and(|(_, last)| {
                let ends_terminal = last
                    .trim_end()
                    .ends_with(['.', ':', ';', '?', '!']);
                !ends_terminal && (starts_lower || (!after_blank && prev_long))
            });

        if can_join {
            let last = &mut blocks.last_mut().unwrap().1;
            let prev_lower = last.chars().rev().nth(1).is_some_and(|c| c.is_lowercase());
            if last.ends_with('-') && prev_lower && starts_lower {
                last.pop();
            } else {
                last.push(' ');
            }
            last.push_str(&body);
        } else {
            blocks.push((is_item, body));
        }
        prev_long = l.chars().count() >= threshold;
        after_blank = false;
    }

    let mut out = String::new();
    for (i, (item, s)) in blocks.iter().enumerate() {
        if i > 0 {
            out.push_str(if *item && blocks[i - 1].0 { "\n" } else { "\n\n" });
        }
        out.push_str(s);
    }
    Regex::new(r"(\S)[ \t]{2,}").unwrap().replace_all(out.trim(), "$1 ").to_string()
}

#[cfg(test)]
mod tests {
    #[test]
    fn limpia_vinetas_y_une_lineas_cortadas() {
        let raw = "Una frase que sigue en la\nlinea siguiente.\n\n• uno\n• dos";
        assert_eq!(super::clean_text(raw), "Una frase que sigue en la linea siguiente.\n\n- uno\n- dos");
    }
}
