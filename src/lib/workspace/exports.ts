// Métodos de `ws`: exportación.
import { save } from "@tauri-apps/plugin-dialog";
import { api, type Node } from "../api";
import { readProps } from "../frontmatter";
import { titleOf, findNode, collectNotes } from "./util";
import { t } from "../i18n.svelte";
import type { Workspace } from "../workspace.svelte";

export const exports = {
  async exportPath(this: Workspace, path: string, format: "md" | "html", name: string) {
    await this.run(async () => {
      const md = this.tabByPath(path)?.content ?? await api.read(path);
      const dest = await save({
        defaultPath: `${name}.${format}`,
        filters: [{ name: format.toUpperCase(), extensions: [format] }],
      });
      if (!dest) return;
      const out = format === "md" ? md : await (await import("../exportHtml")).renderHtml(md, path);
      await api.writeTextExport(dest, out);
      this.status = t("Exportado: {destino}", { destino: dest });
    });
  },

  async exportActive(this: Workspace, format: "md" | "html") {
    const t = this.active;
    if (t?.kind === "note") await this.exportPath(t.path, format, t.name);
  },

  async pdfCollect(this: Workspace, n: Node, base: string | null) {
    const open = this.tabByPath(n.path);
    const content = open && open.kind === "note" ? open.content : await api.read(n.path);
    const group = base ? n.path.slice(base.length + 1).split("/").slice(0, -1).join(" › ") : "";
    return {
      path: n.path,
      title: titleOf(content) ?? n.name.replace(/\.md$/, ""),
      icon: readProps(content).icono || n.icon || "",
      content,
      group,
    };
  },

  async exportPdfNote(this: Workspace, path?: string) {
    const p = path ?? this.active?.path;
    if (!p) return;
    const node = findNode(this.tree, p);
    if (!node) return;
    await this.run(async () => {
      this.status = t("Generando PDF…");
      const { buildPdf, savePdf } = await import("../pdf");
      const bytes = await buildPdf([await this.pdfCollect(node, null)]);
      const dest = await savePdf(bytes, node.name.replace(/\.md$/, ""));
      this.status = dest ? t("PDF exportado: {destino}", { destino: dest }) : "";
    });
  },

  async exportPdfDir(this: Workspace, dir?: string) {
    const d = dir ?? this.selectedDir;
    if (!d) return;
    const node = findNode(this.tree, d);
    if (!node || !node.is_dir) return;
    await this.run(async () => {
      const files = collectNotes(node).filter((n) => n.path.endsWith(".md"));
      if (!files.length) { this.status = t("La carpeta no tiene notas"); return; }
      this.status = t("Generando PDF de {n} notas…", { n: files.length });
      const { buildPdf, savePdf } = await import("../pdf");
      const notes = [];
      for (const f of files) notes.push(await this.pdfCollect(f, node.path));
      const bytes = await buildPdf(notes, { coverTitle: node.name });
      const dest = await savePdf(bytes, node.name);
      this.status = dest ? t("PDF exportado: {destino}", { destino: dest }) : "";
    });
  },
};
