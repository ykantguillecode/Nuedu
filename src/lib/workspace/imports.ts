// Métodos de `ws`: importación y arrastre desde el sistema.
import { api, type ImportResult } from "../api";
import { archivos } from "../api/archivos";
import { isNote, kindOf } from "../fileKinds";
import { lastSeg } from "./util";
import { t, tError } from "../i18n.svelte";
import type { Workspace } from "../workspace.svelte";

const errors = (failed: ImportResult[]) => failed.map((r) => `${r.file} (${tError(r.error)})`).join("; ");

export const imports = {
  dirAt(this: Workspace, px: number, py: number): string | null {
    const r = window.devicePixelRatio || 1;
    const el = document.elementFromPoint(px / r, py / r) as HTMLElement | null;
    return el?.closest<HTMLElement>("[data-dropdir]")?.dataset.dropdir ?? null;
  },

  onNativeDrop(this: Workspace, p: {
    type: "enter" | "over" | "drop" | "leave";
    paths?: string[];
    position?: { x: number; y: number };
  }) {
    if (p.type === "leave") {
      this.nativeOver = false;
      this.dropTarget = null;
      return;
    }
    this.nativeOver = p.type !== "drop";
    const dest = p.position ? this.dirAt(p.position.x, p.position.y) : null;
    this.dropTarget = p.type === "drop" ? null : dest;
    const r = window.devicePixelRatio || 1;
    const at = p.position && { clientX: p.position.x / r, clientY: p.position.y / r };
    if (p.type === "drop") void this.importDropped(p.paths ?? [], dest, at);
  },

  /** Copia imágenes soltadas a adjuntos/ y las inserta en la nota abierta. */
  async importImages(this: Workspace, paths: string[]) {
    const note = this.active?.kind === "note" ? this.active.path : null;
    if (!note || !this.view) {
      this.status = t("Abre una nota antes de soltar imágenes");
      return;
    }
    await this.run(async () => {
      const rels: string[] = [];
      for (const p of paths) rels.push(await api.importImage(p, note));
      if (this.activePath !== note || !this.view) {
        this.status = t("Imágenes guardadas en adjuntos/, sin insertar: cambiaste de nota");
        return;
      }
      (await import("../blocks")).insertImages(this.view, rels);
    });
  },

  /** Copia vídeo y audio soltados a adjuntos/ y los inserta en la nota abierta. */
  async importMedia(this: Workspace, paths: string[]) {
    const note = this.activePath!;
    await this.run(async () => {
      const dir = note.replace(/[\\/][^\\/]*$/, "");
      await api.createDir(dir, "adjuntos").catch(() => {}); // ya existe; si no, falla la copia
      const rels: string[] = [];
      for (const p of paths) rels.push(`adjuntos/${lastSeg(await archivos.fileImport(p, `${dir}/adjuntos`))}`);
      await this.refresh();
      if (this.activePath !== note || !this.view) {
        this.status = t("Archivos guardados en adjuntos/, sin insertar: cambiaste de nota");
        return;
      }
      (await import("../blocks")).insertImages(this.view, rels);
    });
  },

  /** `dir`: carpeta del árbol sobre la que se soltó; `at`: dónde, para preguntar qué hacer con los PDF. */
  async importDropped(this: Workspace, paths: string[], dir: string | null, at?: { clientX: number; clientY: number }) {
    // Sobre una carpeta, una imagen es un archivo más; fuera del árbol se inserta en la nota.
    const images = dir ? [] : paths.filter((p) => kindOf(p) === "image");
    if (images.length) await this.importImages(images);
    const inNote = !dir && this.active?.kind === "note" && this.view;
    const media = inNote ? paths.filter((p) => kindOf(p) === "video" || kindOf(p) === "audio") : [];
    if (media.length) await this.importMedia(media);
    paths = paths.filter((p) => !images.includes(p) && !media.includes(p));
    if (!paths.length) return;
    const d = dir ?? this.targetDir;
    if (!d) {
      this.status = t("Abre una carpeta antes de soltar archivos");
      return;
    }
    const pdfs = this.has("importarPdf") ? paths.filter((p) => kindOf(p) === "pdf") : [];
    const rest = paths.filter((p) => !pdfs.includes(p));
    if (rest.length) await this.addFiles(rest, d);
    if (!pdfs.length) return;
    const convert = () => this.convertPdfs(pdfs, d);
    if (!at) return convert();
    this.showMenu(at as MouseEvent, [
      { label: t("Convertir en nota"), action: convert },
      { label: t("Añadir el archivo"), action: () => this.addFiles(pdfs, d) },
    ]);
  },

  /** Copia los archivos tal cual a la carpeta (las notas, como notas). */
  async addFiles(this: Workspace, paths: string[], dir: string) {
    await this.run(async () => {
      let last: string | null = null;
      const failed: string[] = [];
      for (const p of paths) {
        try {
          last = isNote(p) ? await api.importMd(p, dir) : await archivos.fileImport(p, dir);
        } catch (e) {
          failed.push(`${lastSeg(p)} (${tError(e)})`);
        }
      }
      await this.refresh();
      if (last) {
        this.expanded[dir] = true;
        await this.open(last);
      }
      this.status = failed.length
        ? t("{n} con error: {lista}", { n: failed.length, lista: failed.join("; ") })
        : t("Importado");
    });
  },

  async convertPdfs(this: Workspace, pdfs: string[], dir: string) {
    await this.run(async () => {
      const res = await api.importPdfPaths(pdfs, dir, (done, total, file) => {
        this.status = file ? t("Importando PDF {i}/{n}: {archivo}…", { i: done + 1, n: total, archivo: file }) : t("Terminando importación…");
      });
      await this.finishPdfImport(dir, res.ok, res.failed);
    });
  },

  async importPdf(this: Workspace, dir?: string) {
    const d = dir ?? this.targetDir;
    if (!d) return;
    await this.run(async () => {
      const res = await api.importPdfs(d, (done, total, file) => {
        this.status = file ? t("Importando PDF {i}/{n}: {archivo}…", { i: done + 1, n: total, archivo: file }) : t("Terminando importación…");
      });
      if (!res) { this.status = ""; return; }
      await this.finishPdfImport(d, res.ok, res.failed);
    });
  },

  async finishPdfImport(this: Workspace, d: string, ok: ImportResult[], failed: ImportResult[]) {
    await this.refresh();
    const first = ok[0]?.note;
    if (first) {
      this.expanded[d] = true;
      await this.open(first);
    }
    const base = ok.length === 1 ? t("PDF importado") : t("{n} PDF importados", { n: ok.length });
    this.status = failed.length
      ? `${base}; ${t("{n} con error: {lista}", { n: failed.length, lista: errors(failed) })}`
      : base;
  },
};
