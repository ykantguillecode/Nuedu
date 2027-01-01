import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

export type Estado = { instalado: boolean; descargando: boolean; bytes: number };
export type Parecida = { path: string; name: string; excerpt: string };

export const semantica = {
  estado: () => invoke<Estado>("semantica_estado"),
  descargar: () => invoke<void>("semantica_descargar"),
  cancelar: () => invoke<void>("semantica_cancelar"),
  borrar: () => invoke<void>("semantica_borrar"),
  buscar: (query: string) => invoke<Parecida[]>("search_semantica", { query }),
  etiquetas: (path: string, contenido: string) => invoke<string[]>("etiquetas_sugerir", { path, contenido }),
  /** Bytes descargados hasta ahora; devuelve cómo dejar de escuchar. */
  alProgresar: (f: (bytes: number) => void) => listen<number>("semantica-progreso", (e) => f(e.payload)),
};
