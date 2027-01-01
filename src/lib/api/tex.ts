import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

export type MotorTex = "tectonic" | "latexmk" | null;
export type FalloTex = { linea: number | null; mensaje: string; registro: string };

export const tex = {
  estado: () => invoke<MotorTex>("tex_estado"),
  /** `progreso` recibe los bytes descargados. */
  descargar: async (progreso: (bytes: number) => void) => {
    const unlisten = await listen<number>("tex-progreso", (e) => progreso(e.payload));
    try {
      await invoke<void>("tex_descargar");
    } finally {
      unlisten();
    }
  },
  /** Devuelve la ruta del PDF; si falla, rechaza con un `FalloTex`. */
  compilar: (path: string, forzar: boolean) => invoke<string>("tex_compilar", { path, forzar }),
  cancelar: () => invoke<void>("tex_cancelar"),
};
