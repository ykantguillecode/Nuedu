import { invoke } from "@tauri-apps/api/core";

export type Leido = { texto: string; aviso: string | null; idioma: string | null };

export const reconocer = {
  modelos: (base: string) => invoke<string[]>("reconocer_modelos", { base }),
  vision: (base: string, modelo: string, png: number[]) => invoke<Leido>("reconocer_vision", { base, modelo, png }),
  ocr: (png: number[]) => invoke<Leido>("reconocer_ocr", { png }),
};

/** Servidor y modelo de visión: preferencias de este equipo, no de la bóveda. Sin modelo se usa el OCR. */
export function ajustesVision() {
  return {
    base: localStorage.getItem("nuedu.vision.base") || "http://127.0.0.1:11434/v1",
    modelo: localStorage.getItem("nuedu.vision.modelo") ?? "",
  };
}

export function guardarVision(base: string, modelo: string) {
  localStorage.setItem("nuedu.vision.base", base.trim());
  localStorage.setItem("nuedu.vision.modelo", modelo.trim());
}
