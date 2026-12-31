//! Artículos por DOI o PubMed.
use nuedu_papers::Articulo;

#[tauri::command(async)]
pub fn paper_fetch(entrada: String) -> Result<Articulo, String> {
    let r = nuedu_papers::reconocer(&entrada).ok_or("Escribe un DOI, un PMID o un enlace de doi.org o PubMed")?;
    nuedu_papers::descargar(&r)
}
