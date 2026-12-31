// Un iframe sandbox por plugin activo, colgado de <body>: moverlo en el DOM lo recargaría,
// así que la pestaña del plugin solo lo coloca encima de su hueco.
import { convertFileSrc } from "@tauri-apps/api/core";
import { untrack } from "svelte";
import { api } from "../api";
import { plugins, type Plugin } from "../api/plugins";
import { t, tError } from "../i18n.svelte";
import { ws } from "../workspace.svelte";
import { sanitizeName } from "../workspace/util";
import type { MenuItem } from "../menu";
import { atender, identificar, rutaNota, type Env, urlNueva } from "./host";

type Frame = { plugin: Plugin; el: HTMLIFrameElement; loads: number; commands: Map<string, string> };

const frames = new Map<string, Frame>();
/** Cambia al recargar los plugins: las vistas vuelven a colocar su iframe. */
export const estado = $state({ version: 0 });

const send = (f: Frame, msg: object) => f.el.contentWindow?.postMessage({ nuedu: 1, ...msg }, "*");

function broadcast(evento: string, path: string) {
  const root = ws.vaultRoot;
  if (!root) return;
  const datos = { ruta: path.slice(root.length + 1) };
  for (const f of frames.values()) if (f.plugin.permisos.includes("nota.leer")) send(f, { evento, datos });
}

/** La nota activa o, si se está en otra pestaña (el panel del plugin), la última. */
function currentNote() {
  if (ws.active?.kind === "note") return ws.active;
  const last = ws.lastNoteId === null ? undefined : ws.byId(ws.lastNoteId);
  return last?.kind === "note" ? last : null;
}

async function edit(change: (length: number, from: number, to: number) => { from: number; to: number; insert: string }) {
  const tab = currentNote();
  if (!tab) throw new Error(t("No hay ninguna nota abierta"));
  const view = tab.id === ws.activeId ? ws.view : null;
  const state = view?.state ?? ws.editorStates.get(tab.id);
  if (state) {
    const { from, to } = state.selection.main;
    const tr = state.update({ changes: change(state.doc.length, from, to) });
    sinRed(state.doc.toString(), tr.state.doc.toString());
    if (view) view.dispatch(tr); // el editor avisa a `setContent`
    else {
      ws.editorStates.set(tab.id, tr.state); // conserva el historial de deshacer
      ws.setContent(tab.id, tr.state.doc.toString());
    }
  } else {
    const c = change(tab.content.length, tab.content.length, tab.content.length);
    const nuevo = tab.content.slice(0, c.from) + c.insert + tab.content.slice(c.to);
    sinRed(tab.content, nuevo);
    ws.setContent(tab.id, nuevo);
  }
  if (!(await ws.saveNow(tab.id))) throw new Error(ws.status);
}

// El editor carga solo las imágenes remotas, fuera de la CSP del plugin: sería una vía de salida.
function sinRed(antes: string, despues: string) {
  if (urlNueva(antes, despues)) throw new Error(t("Un plugin no puede añadir direcciones web a las notas"));
}

function vaultRoot(): string {
  if (!ws.vaultRoot) throw new Error(t("No hay vault abierto"));
  return ws.vaultRoot;
}

function env(f: Frame): Env {
  const id = f.plugin.id;
  return {
    "nota.leer": () => {
      const tab = currentNote();
      return tab && { ruta: tab.path.slice(vaultRoot().length + 1), contenido: tab.content };
    },
    "nota.insertar": (texto = "") => edit((_, from, to) => ({ from, to, insert: texto })),
    "nota.reemplazar": (texto = "") => edit((length) => ({ from: 0, to: length, insert: texto })),
    "boveda.listar": () => {
      const root = vaultRoot();
      return ws.notes.map((n) => n.path.slice(root.length + 1));
    },
    "boveda.leer": (rel = "") => {
      const path = rutaNota(rel, vaultRoot(), ws.notes.map((n) => n.path));
      return ws.tabByPath(path)?.content ?? api.read(path);
    },
    "boveda.crear": async (nombre = "", contenido = "", carpeta = "") => {
      const root = vaultRoot();
      const dir = carpeta ? `${root}/${carpeta}` : root;
      if (dir !== root && !ws.nodesByPath.get(dir)?.is_dir) throw new Error(t("No existe esa carpeta"));
      const title = sanitizeName(nombre);
      if (!title) throw new Error(t("Nombre no válido"));
      sinRed("", contenido);
      const path = await api.noteAdd(dir, title, contenido);
      await ws.refresh();
      return path.slice(root.length + 1);
    },
    "ui.comando": (comando = "", titulo = "") => {
      if (f.commands.size >= 20 && !f.commands.has(comando)) throw new Error(t("Demasiados comandos"));
      f.commands.set(comando, titulo.slice(0, 80));
    },
    "ui.panel": () => open(f.plugin),
    "ui.aviso": (texto = "") => {
      ws.status = `${f.plugin.nombre}: ${texto.slice(0, 200)}`;
    },
    "datos.leer": () => plugins.pluginDataGet(id),
    "datos.guardar": (data = "") => plugins.pluginDataSet(id, data),
  };
}

function open(p: Plugin) {
  ws.openView("plugin", `plugin:${p.id}`, p.nombre);
}

export function items(): MenuItem[] {
  const out: MenuItem[] = [];
  for (const f of frames.values()) {
    out.push({ label: f.plugin.nombre, action: () => open(f.plugin) });
    for (const [id, titulo] of f.commands) {
      out.push({ label: `${f.plugin.nombre}: ${titulo}`, action: () => send(f, { evento: "comando", datos: { id } }) });
    }
  }
  return out.length ? [{ separator: true }, ...out] : [];
}

function stop(f: Frame) {
  f.el.remove();
  frames.delete(f.plugin.id);
}

function start(p: Plugin) {
  const el = document.createElement("iframe");
  const f: Frame = { plugin: p, el, loads: 0, commands: new Map() };
  el.setAttribute("sandbox", "allow-scripts"); // sin allow-same-origin: nunca
  el.title = p.nombre;
  el.style.cssText = "position:fixed;visibility:hidden;border:0;z-index:1;width:0;height:0;background:#fff";
  // Si navega a otra página ya no es quien aceptó el usuario: se descarga.
  el.onload = () => {
    if (++f.loads > 1) {
      stop(f);
      estado.version++;
    }
  };
  const path = p.entrada.split("/").map(encodeURIComponent).join("/");
  el.src = `${convertFileSrc("", "nuedu-plugin")}${p.id}/${path}`;
  frames.set(p.id, f);
  document.body.append(el);
}

/** Cierra todos y arranca los activos (tras instalar, activar o desinstalar). */
export async function reload() {
  try {
    const list = await plugins.pluginsList();
    [...frames.values()].forEach(stop);
    list.filter((p) => p.activo).forEach(start);
  } catch (e) {
    ws.status = tError(e);
  }
  estado.version++;
}

/** Coloca el iframe de `id` sobre `slot`; devuelve cómo ocultarlo, o null si no está activo. */
export function mount(id: string, slot: HTMLElement): (() => void) | null {
  const f = frames.get(id);
  if (!f) return null;
  const place = () => {
    const r = slot.getBoundingClientRect();
    Object.assign(f.el.style, { visibility: "visible", left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
  };
  const observer = new ResizeObserver(place);
  observer.observe(slot);
  window.addEventListener("resize", place);
  place();
  return () => {
    observer.disconnect();
    window.removeEventListener("resize", place);
    // Con tamaño, WebKitGTK le entrega el clic derecho aunque esté oculto.
    Object.assign(f.el.style, { visibility: "hidden", width: "0", height: "0" });
  };
}

export function init() {
  window.addEventListener("message", async (e) => {
    const f = identificar(frames.values(), e.source);
    if (!f) return;
    const reply = await atender(f.plugin.permisos, env(f), e.data);
    // Puede haberse desactivado mientras tanto.
    if (reply && frames.get(f.plugin.id) === f) send(f, reply);
  });
  // "nota-guardada": solo guardados de verdad, no las recargas desde disco.
  const write = ws.write;
  ws.write = async function (id: number) {
    const tab = this.byId(id);
    const dirty = tab?.kind === "note" && tab.dirty;
    const ok = await write.call(this, id);
    if (dirty && ok) broadcast("nota-guardada", tab.path);
    return ok;
  };
  $effect.root(() => {
    let last = "";
    $effect(() => {
      const path = ws.active?.kind === "note" ? ws.active.path : "";
      if (path && path !== last) untrack(() => broadcast("nota-abierta", path));
      if (path) last = path;
    });
  });
  void reload();
}
