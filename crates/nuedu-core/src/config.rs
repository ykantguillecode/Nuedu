//! `.nuedu/config.json`: ajustes por bóveda.
use std::fs;

use serde::{Deserialize, Serialize};

use crate::vault::{Vault, write_atomic};

#[derive(Serialize, Deserialize, Clone, Copy, Default)]
#[serde(rename_all = "lowercase")]
pub enum Estudios {
    #[default]
    Universidad,
    Instituto,
    Libre,
}

#[derive(Serialize, Deserialize, Clone, Copy, Default)]
#[serde(rename_all = "lowercase")]
pub enum Fuente {
    #[default]
    Display,
    Serif,
}

#[derive(Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Funciones {
    pub asignaturas: bool,
    pub favoritos: bool,
    pub etiquetas: bool,
    pub esquema: bool,
    pub importar_pdf: bool,
}

impl Default for Funciones {
    fn default() -> Self {
        Funciones { asignaturas: true, favoritos: true, etiquetas: true, esquema: true, importar_pdf: true }
    }
}

#[derive(Serialize, Deserialize)]
pub struct VaultConfig {
    pub version: u32,
    #[serde(default)]
    pub estudios: Estudios,
    #[serde(default)]
    pub fuente: Fuente,
    pub tamano: f64,
    pub ancho: f64,
    #[serde(default)]
    pub funciones: Funciones,
}

pub fn get(v: &Vault) -> Result<Option<VaultConfig>, String> {
    match fs::read_to_string(v.root.join(".nuedu/config.json")) {
        Ok(s) => serde_json::from_str(&s).map(Some).map_err(|e| format!("config.json no válido: {e}")),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

pub fn set(v: &Vault, config: &VaultConfig) -> Result<(), String> {
    let dir = v.root.join(".nuedu");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let json = serde_json::to_string_pretty(config).map_err(|e| e.to_string())?;
    write_atomic(&dir.join("config.json"), json.as_bytes()).map_err(|e| e.to_string())
}
