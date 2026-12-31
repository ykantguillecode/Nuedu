import { open } from "@tauri-apps/plugin-dialog";
import { clock } from "../fileKinds";
import { t } from "../i18n.svelte";
import { relativeSrc } from "../images";
import { ws } from "../workspace.svelte";

export async function anadirArchivo(dir?: string) {
  const d = dir ?? ws.targetDir;
  if (!d) return;
  await ws.run(async () => {
    const sel = await open({ multiple: true });
    if (sel) await ws.addFiles(Array.isArray(sel) ? sel : [sel], d);
  });
}

const saltos = new Map<string, number>();

/** Segundo por el que debe empezar el medio, si se llegó por un enlace `#t=`; una sola vez. */
export function salto(path: string): number | undefined {
  const s = saltos.get(path);
  saltos.delete(path);
  return s;
}

export async function abrirEnlace(path: string, hash?: string) {
  const time = /^t=(\d+(\.\d+)?)/.exec(hash ?? "");
  if (time) saltos.set(path, Number(time[1]));
  await ws.open(path);
}

/** Añade `[mm:ss](archivo#t=…)` donde estaba el cursor de la última nota activa. */
export function insertarMarca(path: string, seconds: number) {
  const tab = ws.lastNoteId === null ? undefined : ws.byId(ws.lastNoteId);
  if (!tab) {
    ws.status = t("Abre una nota antes de insertar la marca de tiempo");
    return;
  }
  const link = `[${clock(seconds)}](${relativeSrc(tab.path, path)}#t=${Math.floor(seconds)})`;
  const doc = tab.content.replace(/\r\n/g, "\n"); // como CodeMirror
  const state = ws.editorStates.get(tab.id);
  let text: string;
  if (state && state.doc.toString() === doc) {
    const at = state.selection.main.to;
    const insert = (at && !/\s/.test(state.sliceDoc(at - 1, at)) ? " " : "") + link;
    const next = state.update({ changes: { from: at, insert }, selection: { anchor: at + insert.length } }).state;
    ws.editorStates.set(tab.id, next);
    text = next.doc.toString();
  } else {
    ws.editorStates.delete(tab.id);
    text = `${doc.replace(/\n*$/, "")}\n\n${link}\n`;
  }
  ws.setContent(tab.id, text);
  ws.status = t("Marca {hora} añadida a «{nombre}»", { hora: clock(seconds), nombre: tab.name });
}
