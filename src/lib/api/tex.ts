import { invoke } from "@tauri-apps/api/core";

export const tex = {
  estado: () => invoke<void>("tex_estado"),
  descargar: () => invoke<void>("tex_descargar"),
  compilar: (path: string) => invoke<void>("tex_compilar", { path }),
  cancelar: () => invoke<void>("tex_cancelar"),
};
