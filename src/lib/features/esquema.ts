import { save } from "@tauri-apps/plugin-dialog";
import { api } from "../api";
import { splitFm } from "../frontmatter";
import { t } from "../i18n.svelte";
import { ws } from "../workspace.svelte";
import { foldTo, layout, loadPrefs, medir, parseOutline, plegado } from "../outline";
import { outlineSvg } from "../outlineSvg";

/** SVG del esquema de la nota tal como se ve: nivel de detalle y ramas contraídas. */
async function render(path: string) {
  const md = ws.tabByPath(path)?.content ?? await api.read(path);
  const name = path.split("/").pop()!.replace(/\.md$/i, "");
  const { detalle, niveles } = loadPrefs();
  const model = parseOutline(md, name, detalle);
  await document.fonts?.ready;
  const laid = layout(model, plegado.get(path) ?? foldTo(model, niveles), medir);
  return { name, svg: outlineSvg(laid, { titulo: model.text, oscuro: false, measure: medir }) };
}

export async function exportarSvg(path: string) {
  await ws.run(async () => {
    const { name, svg } = await render(path);
    const dest = await save({ defaultPath: `${name}.svg`, filters: [{ name: "SVG", extensions: ["svg"] }] });
    if (!dest) return;
    await api.writeTextExport(dest, svg);
    ws.status = t("Exportado: {destino}", { destino: dest });
  });
}

/** Guarda el SVG en adjuntos/ y lo inserta en el cursor de la nota abierta. */
export async function insertarEsquema(path: string) {
  await ws.run(async () => {
    const { name, svg } = await render(path);
    const rel = await api.saveAttachment(path, `esquema-${name}.svg`, new TextEncoder().encode(svg));
    const { insertImages } = await import("../blocks");
    const view = ws.view;
    if (ws.activePath !== path || !view) {
      ws.status = t("Imagen guardada en adjuntos/, sin insertar: cambiaste de nota");
      return;
    }
    // Nunca dentro del frontmatter.
    const start = splitFm(view.state.doc.toString()).bodyStart;
    if (view.state.selection.main.from < start) view.dispatch({ selection: { anchor: start } });
    insertImages(view, [rel]);
    ws.showMap = false;
    view.focus();
  });
}
