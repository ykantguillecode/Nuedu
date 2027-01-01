import { invoke } from "@tauri-apps/api/core";

export const reconocer = {
  modelos: (base: string) => invoke<void>("reconocer_modelos", { base }),
  vision: (base: string, modelo: string, png: number[]) => invoke<void>("reconocer_vision", { base, modelo, png }),
  ocr: (png: number[]) => invoke<void>("reconocer_ocr", { png }),
};
