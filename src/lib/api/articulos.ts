import { invoke } from "@tauri-apps/api/core";

export type Articulo = {
  titulo: string; autores: string[]; revista: string; anio: number | null;
  doi: string | null; pmid: string | null; resumen: string | null; url: string;
};

export const articulos = {
  paperFetch: (entrada: string) => invoke<Articulo>("paper_fetch", { entrada }),
};
