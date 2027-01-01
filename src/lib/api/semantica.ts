import { invoke } from "@tauri-apps/api/core";

export const semantica = {
  estado: () => invoke<void>("semantica_estado"),
  descargar: () => invoke<void>("semantica_descargar"),
  cancelar: () => invoke<void>("semantica_cancelar"),
  borrar: () => invoke<void>("semantica_borrar"),
  buscar: (query: string) => invoke<void>("search_semantica", { query }),
  etiquetas: (path: string, contenido: string) => invoke<void>("etiquetas_sugerir", { path, contenido }),
};
