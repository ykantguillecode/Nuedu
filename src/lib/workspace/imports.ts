// Métodos de `ws`: importación y arrastre desde el sistema.
import { api, type ImportResult } from "../api";
import type { Workspace } from "../workspace.svelte";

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
    if (p.type === "drop") void this.importDropped(p.paths ?? [], dest);
  },

  /** Copia imágenes soltadas a adjuntos/ y las inserta en la nota abierta. */
  async importImages(this: Workspace, paths: string[]) {
    const note = this.active?.kind === "note" ? this.active.path : null;
    if (!note || !this.view) {
      this.status = "Abre una nota antes de soltar imágenes";
      return;
    }
    await this.run(async () => {
      const rels: string[] = [];
      for (const p of paths) rels.push(await api.importImage(p, note));
      if (this.activePath !== note || !this.view) {
        this.status = "Imágenes guardadas en adjuntos/, sin insertar: cambiaste de nota";
        return;
      }
      (await import("../blocks")).insertImages(this.view, rels);
    });
  },

  async importDropped(this: Workspace, paths: string[], dir: string | null) {
    const images = paths.filter((p) => /\.(png|jpe?g|gif|webp|svg|bmp|avif)$/i.test(p));
    if (images.length) await this.importImages(images);
    paths = paths.filter((p) => !images.includes(p));
    if (!paths.length) return;
    const d = dir ?? this.targetDir;
    if (!d) {
      this.status = "Abre una carpeta antes de soltar archivos";
      return;
    }
    await this.run(async () => {
      const pdfs: string[] = [];
      let last: string | null = null;
      let skipped = 0;
      for (const p of paths) {
        const ext = p.split(".").pop()?.toLowerCase();
        if (ext === "pdf") pdfs.push(p);
        else if (ext === "md") last = await api.importMd(p, d);
        else skipped++;
      }
      let failed: ImportResult[] = [];
      if (pdfs.length) {
        const res = await api.importPdfPaths(pdfs, d, (done, total, file) => {
          this.status = file ? `Importando PDF ${done + 1}/${total}: ${file}…` : "Terminando importación…";
        });
        failed = res.failed;
        last = res.ok[res.ok.length - 1]?.note ?? last;
      }
      await this.refresh();
      if (last) {
        this.expanded[d] = true;
        await this.open(last);
      }
      const parts = ["Importado"];
      if (failed.length) {
        parts.push(`${failed.length} PDF con error: ${failed.map((r) => `${r.file} (${r.error})`).join("; ")}`);
      }
      if (skipped) parts.push(`${skipped} archivo(s) ignorados: solo .pdf, .md e imágenes`);
      this.status = parts.join(" · ");
    });
  },

  async importPdf(this: Workspace, dir?: string) {
    const d = dir ?? this.targetDir;
    if (!d) return;
    await this.run(async () => {
      const res = await api.importPdfs(d, (done, total, file) => {
        this.status = file ? `Importando PDF ${done + 1}/${total}: ${file}…` : "Terminando importación…";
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
    const base = ok.length === 1 ? "PDF importado" : `${ok.length} PDF importados`;
    this.status = failed.length
      ? `${base}; ${failed.length} con error: ${failed.map((r) => `${r.file} (${r.error})`).join("; ")}`
      : base;
  },
};
