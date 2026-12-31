//! Artículos por DOI o PubMed.
use std::time::Duration;

use roxmltree::{Document, Node, ParsingOptions};
use serde::Serialize;
use serde_json::Value;

#[derive(Debug, PartialEq)]
pub enum Ref {
    Doi(String),
    Pmid(String),
}

#[derive(Debug, Serialize)]
pub struct Articulo {
    pub titulo: String,
    pub autores: Vec<String>,
    pub revista: String,
    pub anio: Option<i32>,
    pub doi: Option<String>,
    pub pmid: Option<String>,
    pub resumen: Option<String>,
    pub url: String,
}

const EUTILS: &str = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils";

fn strip_ci<'a>(s: &'a str, prefix: &str) -> Option<&'a str> {
    let head = s.get(..prefix.len())?;
    head.eq_ignore_ascii_case(prefix).then(|| &s[prefix.len()..])
}

fn pmid(s: &str) -> Option<Ref> {
    let s = s.trim().trim_end_matches(['/', '.']);
    let valid = (1..=9).contains(&s.len()) && s.bytes().all(|b| b.is_ascii_digit());
    valid.then(|| Ref::Pmid(s.to_string()))
}

fn doi(s: &str) -> Option<Ref> {
    let s = s.trim().trim_end_matches(['.', ',', ';']);
    let (registrant, suffix) = s.strip_prefix("10.")?.split_once('/')?;
    let valid = !registrant.is_empty()
        && registrant.bytes().all(|b| b.is_ascii_digit() || b == b'.')
        && !suffix.is_empty()
        && !s.contains(|c: char| c.is_whitespace() || c.is_control());
    valid.then(|| Ref::Doi(s.to_string()))
}

fn percent_decode(s: &str) -> String {
    let mut out = Vec::new();
    let mut rest = s.as_bytes();
    while let Some((&b, tail)) = rest.split_first() {
        let hex = (b == b'%')
            .then(|| tail.get(..2))
            .flatten()
            .and_then(|h| std::str::from_utf8(h).ok())
            .and_then(|h| u8::from_str_radix(h, 16).ok());
        match hex {
            Some(v) => (out.push(v), rest = &tail[2..]),
            None => (out.push(b), rest = tail),
        };
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn percent_encode(s: &str) -> String {
    s.bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'.' | b'_' | b'~' | b'/' => (b as char).to_string(),
            _ => format!("%{b:02X}"),
        })
        .collect()
}

/// DOI suelto, `doi:…`, enlace de doi.org o de PubMed, o `PMID: N`.
pub fn reconocer(s: &str) -> Option<Ref> {
    let s = s.trim();
    if let Some(rest) = strip_ci(s, "pmid") {
        return pmid(rest.trim_start().trim_start_matches(':'));
    }
    if let Some(rest) = strip_ci(s, "doi:") {
        return doi(rest);
    }
    let url = strip_ci(s, "https://").or_else(|| strip_ci(s, "http://")).unwrap_or(s);
    let url = strip_ci(url, "www.").unwrap_or(url);
    let path = url.split(['?', '#']).next().unwrap_or(url);
    if let Some(rest) = strip_ci(path, "doi.org/").or_else(|| strip_ci(path, "dx.doi.org/")) {
        return doi(&percent_decode(rest));
    }
    if let Some(rest) = strip_ci(path, "pubmed.ncbi.nlm.nih.gov/").or_else(|| strip_ci(path, "ncbi.nlm.nih.gov/pubmed/")) {
        return pmid(rest);
    }
    // Un DOI suelto puede llevar `?` o `#`: va entero.
    doi(s)
}

/// Deshace las entidades de HTML que aparecen en los metadatos.
fn entities(s: &str) -> String {
    let mut out = String::new();
    let mut rest = s;
    while let Some(i) = rest.find('&') {
        out.push_str(&rest[..i]);
        rest = &rest[i..];
        let found = rest.find(';').filter(|&end| end <= 10).and_then(|end| {
            let c = match &rest[1..end] {
                "amp" => '&',
                "lt" => '<',
                "gt" => '>',
                "quot" => '"',
                "apos" => '\'',
                "nbsp" => ' ',
                n => match n.strip_prefix('#')? {
                    h if h.starts_with(['x', 'X']) => char::from_u32(u32::from_str_radix(&h[1..], 16).ok()?)?,
                    d => char::from_u32(d.parse().ok()?)?,
                },
            };
            Some((c, end))
        });
        let (c, end) = found.unwrap_or(('&', 0));
        out.push(c);
        rest = &rest[end + 1..];
    }
    out + rest
}

fn one_line(s: &str) -> String {
    s.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Quita las etiquetas JATS/HTML; cada párrafo o sección queda en el suyo.
fn clean(s: &str) -> String {
    let mut text = String::new();
    let mut rest = s;
    while let Some(i) = rest.find('<') {
        text.push_str(&rest[..i]);
        rest = &rest[i..];
        // Un `<` seguido de espacio o cifra es un "menor que", no una etiqueta.
        let tag = rest[1..].starts_with(|c: char| c.is_ascii_alphabetic() || c == '/' || c == '!');
        let Some(end) = rest.find('>').filter(|_| tag) else {
            text.push('<');
            rest = &rest[1..];
            continue;
        };
        let name = rest[1..end].trim_start_matches('/').split([' ', '/']).next().unwrap_or("");
        let name = name.rsplit(':').next().unwrap_or(name);
        if matches!(name, "p" | "title" | "sec" | "br" | "li") {
            text.push('\n');
        }
        rest = &rest[end + 1..];
    }
    text.push_str(rest);
    entities(&text)
        .lines()
        .map(one_line)
        .filter(|l| !l.is_empty() && !l.eq_ignore_ascii_case("abstract"))
        .collect::<Vec<_>>()
        .join("\n\n")
}

fn title_of(s: &str) -> String {
    one_line(&clean(s))
}

const UNREADABLE: &str = "La respuesta del servidor no se ha podido leer";
const NOT_FOUND: &str = "No se ha encontrado el artículo";

/// Respuesta CSL-JSON de doi.org (Crossref, DataCite…).
fn from_csl(json: &str, doi: &str) -> Result<Articulo, String> {
    let v: Value = serde_json::from_str(json).map_err(|_| UNREADABLE)?;
    // `title` y `container-title` pueden ser cadena o lista.
    let field = |key: &str| {
        let value = &v[key];
        value.as_str().or_else(|| value[0].as_str()).map(title_of).unwrap_or_default()
    };
    let titulo = field("title");
    if titulo.is_empty() {
        return Err(UNREADABLE.into());
    }
    let autores = v["author"]
        .as_array()
        .into_iter()
        .flatten()
        .map(|a| {
            let part = |k: &str| a[k].as_str().unwrap_or_default();
            let name = format!("{} {}", part("given"), part("family"));
            let name = if name.trim().is_empty() { format!("{}{}", part("literal"), part("name")) } else { name };
            title_of(&name)
        })
        .filter(|n| !n.is_empty())
        .collect();
    let year = &v["issued"]["date-parts"][0][0];
    let anio = year.as_i64().or_else(|| year.as_str()?.parse().ok()).and_then(|y| y.try_into().ok());
    let resumen = v["abstract"].as_str().map(clean).filter(|r| !r.is_empty());
    Ok(Articulo {
        titulo,
        autores,
        revista: field("container-title"),
        anio,
        url: format!("https://doi.org/{}", percent_encode(doi)),
        doi: Some(doi.to_string()),
        pmid: None,
        resumen,
    })
}

fn xml(s: &str) -> Result<Document<'_>, String> {
    let options = ParsingOptions { allow_dtd: true, ..Default::default() };
    Document::parse_with_options(s, options).map_err(|_| UNREADABLE.into())
}

fn child<'a, 'i>(node: Node<'a, 'i>, path: &[&str]) -> Option<Node<'a, 'i>> {
    path.iter().try_fold(node, |n, name| n.children().find(|c| c.has_tag_name(*name)))
}

/// Texto de un elemento, incluido el de sus `<i>`, `<sup>`…
fn all_text(node: Node) -> String {
    one_line(&node.descendants().filter(Node::is_text).filter_map(|n| n.text()).collect::<String>())
}

/// Respuesta de `efetch`; un PMID inexistente llega como conjunto vacío.
fn from_pubmed(source: &str) -> Result<Articulo, String> {
    let doc = xml(source)?;
    let entry = child(doc.root_element(), &["PubmedArticle"]).ok_or("No se ha encontrado el artículo")?;
    let citation = child(entry, &["MedlineCitation"]).ok_or(UNREADABLE)?;
    let article = child(citation, &["Article"]).ok_or(UNREADABLE)?;
    let text = |node: Node, path: &[&str]| child(node, path).map(all_text).unwrap_or_default();

    let pmid = text(citation, &["PMID"]);
    let mut titulo = text(article, &["ArticleTitle"]);
    if let Some(t) = titulo.strip_suffix('.') {
        titulo.truncate(t.len());
    }
    if titulo.is_empty() || pmid.is_empty() {
        return Err(UNREADABLE.into());
    }
    let autores = child(article, &["AuthorList"])
        .into_iter()
        .flat_map(|list| list.children().filter(|c| c.has_tag_name("Author")))
        .map(|a| {
            let name = one_line(&format!("{} {}", text(a, &["ForeName"]), text(a, &["LastName"])));
            if name.is_empty() { text(a, &["CollectiveName"]) } else { name }
        })
        .filter(|n| !n.is_empty())
        .collect();
    let date = child(article, &["Journal", "JournalIssue", "PubDate"]);
    let anio = date
        .map(|d| text(d, &["Year"]) + &text(d, &["MedlineDate"]))
        .and_then(|y| y.get(..4)?.parse().ok());
    let resumen = child(article, &["Abstract"])
        .into_iter()
        .flat_map(|a| a.children().filter(|c| c.has_tag_name("AbstractText")))
        .map(|part| match part.attribute("Label") {
            Some(label) => format!("{label}: {}", all_text(part)),
            None => all_text(part),
        })
        .collect::<Vec<_>>()
        .join("\n\n");
    // Solo la lista propia: las de las referencias traen DOI ajenos.
    let doi = child(entry, &["PubmedData", "ArticleIdList"])
        .and_then(|list| list.children().find(|c| c.attribute("IdType") == Some("doi")))
        .map(all_text)
        .filter(|d| !d.is_empty());
    Ok(Articulo {
        titulo,
        autores,
        revista: text(article, &["Journal", "Title"]),
        anio,
        url: match &doi {
            Some(doi) => format!("https://doi.org/{}", percent_encode(doi)),
            None => format!("https://pubmed.ncbi.nlm.nih.gov/{pmid}/"),
        },
        doi,
        pmid: Some(pmid),
        resumen: Some(resumen).filter(|r| !r.is_empty()),
    })
}

/// Primer PMID de una respuesta de `esearch`.
fn first_id(source: &str) -> Option<String> {
    let doc = xml(source).ok()?;
    child(doc.root_element(), &["IdList", "Id"]).map(all_text)
}

fn get(url: &str, accept: &str) -> Result<String, String> {
    let agent: ureq::Agent = ureq::Agent::config_builder()
        .https_only(true)
        .timeout_global(Some(Duration::from_secs(15)))
        .max_redirects(5)
        .user_agent(concat!("Nuedu/", env!("CARGO_PKG_VERSION")))
        .build()
        .into();
    let mut response = agent.get(url).header("Accept", accept).call().map_err(|e| match e {
        ureq::Error::StatusCode(400 | 404 | 410) => NOT_FOUND,
        _ => "No se pudo conectar; revisa la conexión a internet",
    })?;
    response.body_mut().with_config().limit(5 * 1024 * 1024).read_to_string().map_err(|_| UNREADABLE.into())
}

fn efetch(pmid: &str) -> Result<Articulo, String> {
    from_pubmed(&get(&format!("{EUTILS}/efetch.fcgi?db=pubmed&id={pmid}&retmode=xml"), "text/xml")?)
}

/// El mismo artículo en PubMed, si está.
fn by_doi(doi: &str) -> Option<Articulo> {
    let term = percent_encode(&format!("{doi}[doi]"));
    let found = get(&format!("{EUTILS}/esearch.fcgi?db=pubmed&term={term}"), "text/xml").ok()?;
    let article = efetch(&first_id(&found)?).ok()?;
    article.doi.as_deref()?.eq_ignore_ascii_case(doi).then_some(article)
}

pub fn descargar(r: &Ref) -> Result<Articulo, String> {
    match r {
        Ref::Pmid(id) => efetch(id),
        Ref::Doi(doi) => {
            let url = format!("https://doi.org/{}", percent_encode(doi));
            let mut article = from_csl(&get(&url, "application/vnd.citationstyles.csl+json")?, doi)?;
            // Crossref a menudo no trae resumen: se busca en PubMed.
            if article.resumen.is_none()
                && let Some(found) = by_doi(doi)
            {
                article.resumen = found.resumen;
                article.pmid = found.pmid;
            }
            Ok(article)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reconoce_las_formas_habituales() {
        let d = |s: &str| Some(Ref::Doi(s.into()));
        let p = |s: &str| Some(Ref::Pmid(s.into()));
        for (input, expected) in [
            (" 10.1371/journal.pone.0000308. ", d("10.1371/journal.pone.0000308")),
            ("DOI: 10.7554/eLife.00013", d("10.7554/eLife.00013")),
            ("https://doi.org/10.1002/(SICI)1097%3C1%3E?x=1", d("10.1002/(SICI)1097<1>")),
            ("dx.doi.org/10.5281/zenodo.1003150", d("10.5281/zenodo.1003150")),
            ("https://pubmed.ncbi.nlm.nih.gov/17375194/?dopt=Abstract", p("17375194")),
            ("https://www.ncbi.nlm.nih.gov/pubmed/17375194", p("17375194")),
            ("PMID: 17375194", p("17375194")),
            ("pmid17375194", p("17375194")),
            ("17375194", None),
            ("PMID: abc", None),
            ("10.1371", None),
            ("10.1371/a b", None),
            ("https://example.com/10.1/x", None),
            ("añ", None),
            ("", None),
        ] {
            assert_eq!(reconocer(input), expected, "{input}");
        }
    }

    #[test]
    fn crossref_y_datacite() {
        let a = from_csl(include_str!("../tests/fixtures/crossref.json"), "10.1371/journal.pone.0000308").unwrap();
        assert_eq!(a.titulo, "Sharing Detailed Research Data Is Associated with Increased Citation Rate");
        assert_eq!(a.autores, ["Heather A. Piwowar", "Roger S. Day", "Douglas B. Fridsma"]);
        assert_eq!((a.revista.as_str(), a.anio, a.resumen), ("PLoS ONE", Some(2007), None));
        assert_eq!(a.url, "https://doi.org/10.1371/journal.pone.0000308");

        let a = from_csl(include_str!("../tests/fixtures/crossref_jats.json"), "10.7554/eLife.00013").unwrap();
        let resumen = a.resumen.unwrap();
        assert!(resumen.starts_with("Bacterially-produced") && !resumen.contains('<'), "{resumen}");

        let a = from_csl(include_str!("../tests/fixtures/datacite.json"), "10.5281/zenodo.1003150").unwrap();
        assert_eq!((a.titulo.as_str(), a.anio), ("Citation File Format (Cff)", Some(2017)));
        assert_eq!(a.autores, ["Stephan Druskat"]);
        assert!(a.resumen.unwrap().starts_with("The Citation File Format (CFF) is"));

        let a = from_csl(r#"{"title":["A <i>b</i> &amp; c"],"container-title":["R"]}"#, "10.1/x").unwrap();
        assert_eq!((a.titulo.as_str(), a.revista.as_str()), ("A b & c", "R"));
        assert!(from_csl("<html>", "10.1/x").is_err());
    }

    #[test]
    fn limpia_el_resumen_sin_perder_menor_que() {
        let jats = "<jats:title>Abstract</jats:title><jats:p>p < 0.05 y <jats:italic>x</jats:italic> &lt; 2</jats:p>\n<jats:p>&#945;&#x3B2; &nada</jats:p>";
        assert_eq!(clean(jats), "p < 0.05 y x < 2\n\nαβ &nada");
    }

    #[test]
    fn pubmed() {
        let a = from_pubmed(include_str!("../tests/fixtures/efetch.xml")).unwrap();
        assert_eq!(a.titulo, "Sharing detailed research data is associated with increased citation rate");
        assert_eq!(a.autores, ["Heather A Piwowar", "Roger S Day", "Douglas B Fridsma"]);
        assert_eq!((a.revista.as_str(), a.anio), ("PloS one", Some(2007)));
        assert_eq!(a.doi.as_deref(), Some("10.1371/journal.pone.0000308"));
        assert_eq!(a.pmid.as_deref(), Some("17375194"));
        assert!(a.resumen.unwrap().starts_with("BACKGROUND: Sharing research data"));

        assert_eq!(from_pubmed(include_str!("../tests/fixtures/empty.xml")).unwrap_err(), NOT_FOUND);

        let mixed = "<S><PubmedArticle><MedlineCitation><PMID>1</PMID><Article>\
            <Journal><JournalIssue><PubDate><MedlineDate>1998 Dec-1999 Jan</MedlineDate></PubDate></JournalIssue></Journal>\
            <ArticleTitle>Gene <i>BRCA<sup>1</sup></i> in mice.</ArticleTitle>\
            <AuthorList><Author><CollectiveName>Grupo X</CollectiveName></Author></AuthorList>\
            </Article></MedlineCitation></PubmedArticle></S>";
        let a = from_pubmed(mixed).unwrap();
        assert_eq!((a.titulo.as_str(), a.anio), ("Gene BRCA1 in mice", Some(1998)));
        assert_eq!((a.autores, a.doi, a.resumen), (vec!["Grupo X".to_string()], None, None));
        assert_eq!(a.url, "https://pubmed.ncbi.nlm.nih.gov/1/");
    }

    #[test]
    fn esearch() {
        assert_eq!(first_id(include_str!("../tests/fixtures/esearch.xml")).as_deref(), Some("17375194"));
        assert_eq!(first_id(include_str!("../tests/fixtures/esearch_none.xml")), None);
    }

    /// Contra las APIs reales: `cargo test -p nuedu-papers -- --ignored`.
    #[test]
    #[ignore = "necesita red"]
    fn descarga_real() {
        let a = descargar(&reconocer("10.1371/journal.pone.0000308").unwrap()).unwrap();
        assert_eq!(a.pmid.as_deref(), Some("17375194"));
        assert!(a.resumen.is_some());
        assert!(descargar(&Ref::Doi("10.5281/zenodo.1003150".into())).unwrap().resumen.is_some());
        assert_eq!(descargar(&Ref::Doi("10.9999/no-existe-xyz".into())).unwrap_err(), NOT_FOUND);
        assert_eq!(descargar(&Ref::Pmid("999999999".into())).unwrap_err(), NOT_FOUND);
    }
}
