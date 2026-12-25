import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { open, save } from "@tauri-apps/plugin-dialog";


export type Node = {
  name: string; path: string; is_dir: boolean; modified: number; icon: string | null; children: Node[];
  tags: string[]; subject: string | null; parcial: string | null; // ids
};

export type Parcial = { id: string; nombre: string; fecha: string; carpeta: string | null };
export type Subject = {
  id: string; nombre: string; alias: string[];
  carpeta: string | null; // relativa a la bóveda
  color: string; profesor: string; creditos: string; cuatrimestre: string;
  descripcion: string; parciales: Parcial[];
};
export type Feature = "asignaturas" | "favoritos" | "etiquetas" | "esquema" | "importarPdf";
export type VaultConfig = {
  version: 1; estudios: "universidad" | "instituto" | "libre";
  fuente: "display" | "serif"; tamano: number; ancho: number;
  funciones: Record<Feature, boolean>;
};


export type SubjectConfig = {
  profesor: string;
  creditos: string;
  cuatrimestre: string;
  color: string;
  descripcion: string;
  examenes: Record<string, string>;
};


export type ImportResult = { file: string; note: string | null; error: string | null };
export type SearchResult = { path: string; name: string; is_dir: boolean; excerpt: string; tags: string[] };


export const api = {
  pickFolder: async () => {
    const dir = await open({ directory: true, multiple: false });
    return typeof dir === "string" ? dir : null;
  },
  setVault: (path: string) => invoke<string>("set_vault", { path }),
  subjectsGet: () => invoke<Subject[]>("subjects_get"),
  subjectsSet: (subjects: Subject[]) => invoke<void>("subjects_set", { subjects }),
  configGet: () => invoke<VaultConfig | null>("config_get"),
  configSet: (config: VaultConfig) => invoke<void>("config_set", { config }),
  saveAttachment: (notePath: string, name: string, bytes: Uint8Array) =>
    invoke<string>("save_attachment", bytes, {
      headers: { "x-note": encodeURIComponent(notePath), "x-name": encodeURIComponent(name) },
    }),
  importImage: (srcPath: string, notePath: string) => invoke<string>("import_image", { srcPath, notePath }),
  writeTextExport: (dest: string, content: string) => invoke<void>("write_text_export", { dest, content }),
  lastVault: () => invoke<string | null>("last_vault_get"),
  saveLastVault: (path: string) => invoke<void>("last_vault_set", { path }),
  metaRead: (dir: string, name: string) => invoke<string | null>("meta_read", { dir, name }),
  metaWrite: (dir: string, name: string, content: string) => invoke<void>("meta_write", { dir, name, content }),
  tree: () => invoke<Node[]>("vault_tree"),
  searchVault: (query: string) => invoke<SearchResult[]>("search_vault", { query }),
  read: (path: string) => invoke<string>("read_note", { path }),
  write: (path: string, content: string) => invoke<void>("write_note", { path, content }),
  createDir: (parent: string, name: string) => invoke<string>("create_dir", { parent, name }),
  createNote: (dir: string, name: string) => invoke<string>("create_note", { dir, name }),
  importPdfs: async (
    dir: string,
    onProgress?: (done: number, total: number, file: string | null) => void
  ) => {
    const sel = await open({ multiple: true, filters: [{ name: "PDF", extensions: ["pdf"] }] });
    if (!sel) return null;
    const paths = Array.isArray(sel) ? sel : [sel];
    if (paths.length === 0) return null;
    return api.importPdfPaths(paths, dir, onProgress);
  },
  importPdfPaths: async (
    paths: string[],
    dir: string,
    onProgress?: (done: number, total: number, file: string | null) => void
  ) => {
    const unlisten = await listen<{ done: number; total: number; file: string | null }>(
      "import-progress",
      (e) => onProgress?.(e.payload.done, e.payload.total, e.payload.file)
    );
    try {
      const results = await invoke<ImportResult[]>("import_pdfs", { pdfPaths: paths, dir });
      return {
        ok: results.filter((r) => r.note),
        failed: results.filter((r) => r.error),
      };
    } finally {
      unlisten();
    }
  },
  exportNote: async (path: string, format: "md" | "html", suggested: string) => {
    const dest = await save({
      defaultPath: `${suggested}.${format}`,
      filters: [{ name: format.toUpperCase(), extensions: [format] }],
    });
    if (!dest) return null;
    await invoke("export_note", { path, dest, format });
    return dest;
  },
  watchVault: () => invoke<void>("watch_vault"),
  rename: (path: string, newName: string) => invoke<string>("rename_entry", { path, newName }),
  remove: (path: string) => invoke<void>("delete_entry", { path }),
  move: (path: string, destDir: string) => invoke<string>("move_entry", { path, destDir }),
  importMd: (srcPath: string, dir: string) => invoke<string>("import_md", { srcPath, dir }),
};
