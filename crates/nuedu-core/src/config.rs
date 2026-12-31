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
    pub repaso: bool,
    /// Claves de versiones más nuevas: se conservan al guardar.
    #[serde(flatten)]
    pub otros: serde_json::Map<String, serde_json::Value>,
}

impl Default for Funciones {
    fn default() -> Self {
        Funciones { asignaturas: true, favoritos: true, etiquetas: true, esquema: true, importar_pdf: true, repaso: true, otros: Default::default() }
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
    /// Claves de versiones más nuevas: se conservan al guardar.
    #[serde(flatten)]
    pub otros: serde_json::Map<String, serde_json::Value>,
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

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testutil::Tmp;

    #[test]
    fn claves_desconocidas_se_conservan() {
        let t = Tmp::new();
        let f = t.file(".nuedu/config.json", r#"{"version":1,"tamano":15,"ancho":780,"nueva":1,"funciones":{"otra":false}}"#);
        let v = Vault::open(t.path().to_str().unwrap()).unwrap();
        set(&v, &get(&v).unwrap().unwrap()).unwrap();
        let json: serde_json::Value = serde_json::from_str(&fs::read_to_string(f).unwrap()).unwrap();
        assert_eq!((&json["nueva"], &json["funciones"]["otra"]), (&1.into(), &false.into()));
    }
}
