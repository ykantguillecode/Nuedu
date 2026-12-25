//! Lectura del frontmatter YAML (solo las claves que usa la app).

/// Divide en (líneas del frontmatter, cuerpo). Sin cierre `---` no hay frontmatter.
pub fn split(md: &str) -> (&str, &str) {
    let Some(after) = md.strip_prefix("---\n").or_else(|| md.strip_prefix("---\r\n")) else {
        return ("", md);
    };
    let mut offset = 0;
    for line in after.split_inclusive('\n') {
        if line.trim_end() == "---" {
            return (&after[..offset], &after[offset + line.len()..]);
        }
        offset += line.len();
    }
    ("", md)
}

fn unquote(s: &str) -> &str {
    s.trim().trim_matches('"').trim_matches('\'')
}

/// Valor escalar de una clave de primer nivel.
pub fn get(md: &str, key: &str) -> Option<String> {
    split(md)
        .0
        .lines()
        .find_map(|l| l.strip_prefix(key)?.strip_prefix(':'))
        .map(|v| unquote(v).to_string())
        .filter(|v| !v.is_empty())
}

pub fn tags(md: &str) -> Vec<String> {
    let mut tags: Vec<String> = Vec::new();
    let mut in_list = false;
    let mut push = |s: &str| {
        let t = unquote(s);
        if !t.is_empty() {
            tags.push(t.to_string());
        }
    };
    for line in split(md).0.lines() {
        if let Some(value) = line.trim().strip_prefix("etiquetas:") {
            let value = value.trim();
            in_list = value.is_empty();
            value.trim_start_matches('[').trim_end_matches(']').split(',').for_each(&mut push);
        } else if in_list {
            if let Some(tag) = line.trim().strip_prefix("- ") {
                push(tag);
            } else if !line.trim().is_empty() {
                in_list = false;
            }
        }
    }
    tags.sort_by_key(|t| t.to_lowercase());
    tags.dedup_by(|a, b| a.to_lowercase() == b.to_lowercase());
    tags
}

#[cfg(test)]
mod tests {
    #[test]
    fn claves_y_etiquetas() {
        let md = "---\nasignatura: \"Genética\"\netiquetas:\n  - b\n  - A\n---\ncuerpo";
        assert_eq!(super::get(md, "asignatura").as_deref(), Some("Genética"));
        assert_eq!(super::get(md, "parcial"), None);
        assert_eq!(super::tags(md), ["A", "b"]);
        assert_eq!(super::split(md).1, "cuerpo");
        assert_eq!(super::tags("---\netiquetas: [x, y]\n---\n"), ["x", "y"]);
    }
}
