import { invoke } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";

export type Node = { name: string; path: string; is_dir: boolean; modified: number; icon: string | null; children: Node[] };

export type SubjectConfig = {
  profesor: string;
  creditos: string;
  cuatrimestre: string;
  color: string;
  descripcion: string;
  examenes: Record<string, string>;
};

export const api = {
  pickFolder: async () => {
    const dir = await open({ directory: true, multiple: false });
    return typeof dir === "string" ? dir : null;
  },
  setVault: (path: string) => invoke<void>("set_vault", { path }),
  lastVault: () => invoke<string | null>("last_vault_get"),
  saveLastVault: (path: string) => invoke<void>("last_vault_set", { path }),
  metaRead: (dir: string, name: string) => invoke<string | null>("meta_read", { dir, name }),
  metaWrite: (dir: string, name: string, content: string) => invoke<void>("meta_write", { dir, name, content }),
  tree: () => invoke<Node[]>("vault_tree"),
  read: (path: string) => invoke<string>("read_note", { path }),
  write: (path: string, content: string) => invoke<void>("write_note", { path, content }),
  createDir: (parent: string, name: string) => invoke<string>("create_dir", { parent, name }),
  createNote: (dir: string, name: string) => invoke<string>("create_note", { dir, name }),
  importPdf: async (dir: string) => {
    const file = await open({ multiple: false, filters: [{ name: "PDF", extensions: ["pdf"] }] });
    if (typeof file !== "string") return null;
    return invoke<string>("import_pdf", { pdfPath: file, dir });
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
  importPdfFrom: (pdfPath: string, dir: string) => invoke<string>("import_pdf", { pdfPath, dir }),
  importMd: (srcPath: string, dir: string) => invoke<string>("import_md", { srcPath, dir }),
};