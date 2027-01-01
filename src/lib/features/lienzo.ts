import { api } from "../api";
import { aSvg } from "../canvas/svg";
import { splitFm } from "../frontmatter";
import { resolveImagePath } from "../images";
import { t } from "../i18n.svelte";
import { ws } from "../workspace.svelte";

/** Crea un lienzo en adjuntos/, lo inserta en la nota abierta y lo abre para dibujar. */
export async function insertarLienzo() {
  const nota = ws.active?.kind === "note" ? ws.active.path : null;
  if (!nota) return;
  await ws.run(async () => {
    const svg = aSvg({ ancho: 794, alto: 1123, trazos: [] });
    const rel = await api.saveAttachment(nota, "lienzo.svg", new TextEncoder().encode(svg));
    const { insertImages } = await import("../blocks");
    const view = ws.view;
    if (ws.activePath !== nota || !view) {
      ws.status = t("Imagen guardada en adjuntos/, sin insertar: cambiaste de nota");
      return;
    }
    // Nunca dentro del frontmatter.
    const start = splitFm(view.state.doc.toString()).bodyStart;
    if (view.state.selection.main.from < start) view.dispatch({ selection: { anchor: start } });
    insertImages(view, [rel]);
    await ws.refresh();
    const path = resolveImagePath(rel, nota);
    if (path) await ws.open(path);
  });
}
