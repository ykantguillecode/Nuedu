import { invoke } from "@tauri-apps/api/core";

export type Entrada =
  | { tipo: "Abrir"; ruta: string }
  | { tipo: "GuardarArchivos"; rutas: string[] }
  | { tipo: "GuardarTexto"; texto: string; titulo: string; fuente: string }
  | { tipo: "Seleccion" }
  | { tipo: "Ocr" };
export type Integracion = { id: string; disponible: boolean; instalada: boolean };

export const escritorio = {
  entradasTake: () => invoke<Entrada[]>("entradas_take"),
  seleccionSistema: () => invoke<string | null>("seleccion_sistema"),
  integracionEstado: () => invoke<Integracion[]>("integracion_estado"),
  integracionSet: (id: string, activa: boolean) => invoke<void>("integracion_set", { id, activa }),
};
