import { invoke } from "@tauri-apps/api/core";

export type Texto = { texto: string; aviso: string | null };

export const ocr = {
  ocrCapture: () => invoke<Texto | null>("ocr_capture"),
};
