import { invoke } from "@tauri-apps/api/core";

export type PdfInfo = { paginas: [number, number][] };
export type Fragmento = { x: number; y: number; w: number; h: number; texto: string };

export const archivos = {
  fileImport: (src: string, dir: string) => invoke<string>("file_import", { src, dir }),
  fileOpenExternal: (path: string) => invoke<void>("file_open_external", { path }),
  fileReveal: (path: string) => invoke<void>("file_reveal", { path }),
  mediaUrl: (path: string) => invoke<string | null>("media_url", { path }),
  pdfInfo: (path: string) => invoke<PdfInfo>("pdf_info", { path }),
  pdfPage: (path: string, pagina: number, ancho: number) => invoke<ArrayBuffer>("pdf_page", { path, pagina, ancho }),
  pdfText: (path: string, pagina: number) => invoke<Fragmento[]>("pdf_text", { path, pagina }),
};
