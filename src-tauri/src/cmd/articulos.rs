//! Artículos por DOI o PubMed.
#![allow(unused_variables)] // stubs
use nuedu_papers::Articulo;

#[tauri::command(async)]
pub fn paper_fetch(entrada: String) -> Result<Articulo, String> {
    Err("No implementado".into())
}
