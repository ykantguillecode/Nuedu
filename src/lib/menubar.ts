// Menús de la barra de título: las mismas órdenes que hay repartidas por la app, en un sitio fijo.
// Lo que no se puede usar ahora sale desactivado; las funciones apagadas en Ajustes no salen.
import { redo, selectAll, undo } from "@codemirror/commands";
import { openSearchPanel } from "@codemirror/search";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { tick } from "svelte";
import type { Ambito } from "./api/estudio";
import { anadirArchivo } from "./features/archivos";
import { guardarArticulo } from "./features/articulos";
import { guardarSeleccion } from "./features/escritorio";
import { capturar } from "./features/ocr";
import { pluginItems } from "./features/plugins";
import { i18n, setLang, t } from "./i18n.svelte";
import { exportMenu, formatItems, insertItems, studyItems, type MenuItem } from "./menu";
import { setTheme, theme } from "./theme.svelte";
import { commitEdits, HOME, stem } from "./workspace/util";
import { ws, type Mode } from "./workspace.svelte";

const sep: MenuItem = { separator: true };

/** Vistas de la barra lateral; las apagadas en Ajustes no están. */
export function vistas() {
  return ([
    { id: "subjects", icon: "book", label: t("Asignaturas"), on: ws.has("asignaturas") },
    { id: "files", icon: "files", label: t("Archivos"), on: true },
    { id: "search", icon: "search", label: t("Buscar"), on: true },
    { id: "favorites", icon: "star", label: t("Favoritos"), on: ws.has("favoritos") },
    { id: "tags", icon: "tag", label: t("Etiquetas"), on: ws.has("etiquetas") },
  ] as const).filter((v) => v.on);
}
/** Una vista desactivada en Ajustes cae en Archivos. */
export const vistaActual = (): Mode => (vistas().some((v) => v.id === ws.mode) ? ws.mode : "files");

export async function buscarEnBoveda() {
  if (!ws.vaultRoot) return;
  ws.mode = "search";
  ws.showSide = true;
  await tick();
  document.querySelector<HTMLInputElement>(".searchbox input")?.focus();
}

/** El editor, si es lo que tiene el foco (las celdas de tabla y los campos van por su cuenta). */
function editor() {
  const a = document.activeElement;
  return ws.view && (!a || a === document.body || a === ws.view.contentDOM) ? ws.view : null;
}

async function pegar() {
  const view = editor();
  try {
    const text = await navigator.clipboard.readText();
    if (view) view.dispatch(view.state.replaceSelection(text));
    else document.execCommand("insertText", false, text);
  } catch {
    ws.status = t("Pega con Ctrl+V (portapapeles no disponible)");
  }
}

const seleccion = () => {
  const { view } = ws;
  const sel = view?.state.selection.main;
  if (view && sel && !sel.empty && document.activeElement === view.contentDOM) return view.state.sliceDoc(sel.from, sel.to);
  return globalThis.window?.getSelection()?.toString() ?? "";
};

function archivo(): MenuItem[] {
  const off = !ws.vaultRoot;
  const tab = ws.active;
  const note = tab?.kind === "note" ? tab : null;
  const guardado = (action?: MenuItem["action"]) => async () => {
    await commitEdits();
    await action?.();
  };
  return [
    { label: t("Nueva nota"), hint: "Ctrl+N", disabled: off, action: () => ws.newNote() },
    ...(ws.has("asignaturas") ? [{ label: t("Nueva asignatura"), disabled: off, action: () => ws.newSubject() }] : []),
    { label: t("Nueva carpeta…"), disabled: off, action: () => ws.newDir({ path: ws.vaultRoot!, name: ws.vaultName }) },
    sep,
    { label: t("Abrir carpeta…"), hint: "Ctrl+O", action: () => ws.openVault() },
    sep,
    { label: t("Añadir archivo…"), disabled: off, action: () => anadirArchivo() },
    ...(ws.has("importarPdf") ? [{ label: t("Importar PDF como nota…"), disabled: off, action: () => ws.importPdf() }] : []),
    { label: t("Guardar artículo (DOI/PubMed)…"), disabled: off, action: () => guardarArticulo() },
    sep,
    { label: t("Guardar"), hint: "Ctrl+S", disabled: !note, action: guardado(async () => { await ws.saveNow(note!.id); }) },
    ...exportMenu(note?.path ?? "").map((i) => ({ ...i, disabled: !note, action: guardado(i.action) })),
    sep,
    { label: t("Cerrar pestaña"), hint: "Ctrl+W", disabled: !tab, action: guardado(() => ws.close(tab!.id)) },
    { label: t("Cerrar todas"), disabled: !tab, action: guardado(() => ws.closeAll()) },
    sep,
    { label: t("Ajustes…"), hint: "Ctrl+,", action: () => { ws.settings = "general"; } },
    { label: t("Salir"), action: () => getCurrentWindow().close() },
  ];
}

function edicion(): MenuItem[] {
  const view = ws.active?.kind === "note" && !ws.showMap ? ws.view : null;
  const text = seleccion();
  const exec = (command: string) => () => { document.execCommand(command); };
  const history = (run: typeof undo, command: string) => () => {
    const v = editor();
    if (v) run(v);
    else document.execCommand(command);
  };
  return [
    { label: t("Deshacer"), hint: "Ctrl+Z", action: history(undo, "undo") },
    { label: t("Rehacer"), hint: "Ctrl+Mayús+Z", action: history(redo, "redo") },
    sep,
    { label: t("Cortar"), hint: "Ctrl+X", action: exec("cut") },
    { label: t("Copiar"), hint: "Ctrl+C", action: exec("copy") },
    { label: t("Pegar"), hint: "Ctrl+V", action: pegar },
    { label: t("Seleccionar todo"), hint: "Ctrl+A", action: history(selectAll, "selectAll") },
    sep,
    { label: t("Buscar y reemplazar en la nota"), hint: "Ctrl+F", disabled: !view, action: () => { openSearchPanel(view!); } },
    { label: t("Buscar en la bóveda"), hint: "Ctrl+Mayús+F", disabled: !ws.vaultRoot, action: buscarEnBoveda },
    { label: t("Guardar selección como nota nueva…"), disabled: !ws.vaultRoot || !text, action: () => guardarSeleccion(text) },
  ];
}

const nota = () => (ws.active?.kind === "note" && !ws.showMap ? ws.view : null);

function insertar(): MenuItem[] {
  return [
    ...insertItems(nota()),
    sep,
    { label: t("Capturar texto de la pantalla"), disabled: !ws.vaultRoot, action: () => capturar() },
    ...pluginItems(),
  ];
}

function estudio(): MenuItem[] {
  const tab = ws.active;
  const note = tab?.kind === "note" ? tab : null;
  const id = tab?.kind === "home" ? tab.path.slice(HOME.length) : note ? ws.nodesByPath.get(note.path)?.subject : null;
  const subject = id && ws.has("asignaturas") ? ws.subjectById(id) : undefined;
  const group = (ambito: Ambito | null, nombre: string, repaso: string, examen: string) =>
    studyItems(ambito ?? { tipo: "boveda" }, nombre).map((item, i) => ({ ...item, label: i ? examen : repaso, disabled: !ambito }));
  const items: MenuItem[] = [
    ...group(note ? { tipo: "nota", path: note.path } : null, note ? stem(note.path) : "",
      t("Repasar tarjetas de la nota"), t("Simular examen de la nota")),
    ...(ws.has("asignaturas") ? group(subject ? { tipo: "asignatura", id: subject.id } : null, subject?.nombre ?? "",
      t("Repasar tarjetas de la asignatura"), t("Simular examen de la asignatura")) : []),
    ...group(ws.vaultRoot ? { tipo: "boveda" } : null, ws.vaultName,
      t("Repasar tarjetas de toda la bóveda"), t("Simular examen de toda la bóveda")),
  ];
  if (ws.has("esquema")) {
    if (items.length) items.push(sep);
    items.push({ label: t("Esquema de la nota"), hint: "Ctrl+M", disabled: !note, checked: ws.showMap && !!note, action: () => { ws.showMap = !ws.showMap; } });
  }
  return items;
}

function ver(): MenuItem[] {
  const radio = (label: string, checked: boolean, action: () => void): MenuItem => ({ label, checked, radio: true, action });
  return [
    ...vistas().map((v) => ({ ...radio(v.label, ws.showSide && vistaActual() === v.id, () => { ws.mode = v.id; ws.showSide = true; }), disabled: !ws.vaultRoot })),
    sep,
    { label: t("Barra lateral"), hint: "Ctrl+\\", checked: ws.showSide, disabled: !ws.vaultRoot, action: () => { ws.showSide = !ws.showSide; } },
    { label: t("Propiedades"), hint: "Ctrl+Alt+B", checked: ws.showProps && ws.active?.kind === "note", disabled: ws.active?.kind !== "note", action: () => { ws.showProps = !ws.showProps; } },
    sep,
    radio(t("Tema claro"), theme.pref === "light", () => setTheme("light")),
    radio(t("Tema oscuro"), theme.pref === "dark", () => setTheme("dark")),
    radio(t("Tema del sistema"), theme.pref === "system", () => setTheme("system")),
    sep,
    // Cada idioma se llama como en sí mismo.
    radio(`${t("Idioma")}: Español`, i18n.lang === "es", () => setLang("es")),
    radio(`${t("Idioma")}: English`, i18n.lang === "en", () => setLang("en")),
    sep,
    { label: t("Pestaña siguiente"), hint: "Ctrl+Tab", disabled: ws.tabs.length < 2, action: () => ws.cycle(1) },
    { label: t("Pestaña anterior"), hint: "Ctrl+Mayús+Tab", disabled: ws.tabs.length < 2, action: () => ws.cycle(-1) },
  ];
}

function ayuda(): MenuItem[] {
  const ajustes = (section: string) => () => { ws.settings = section; };
  return [
    { label: t("Atajos de teclado"), action: ajustes("atajos") },
    { label: t("Plugins…"), disabled: !ws.vaultRoot, action: ajustes("plugins") },
    { label: t("Integración con el sistema…"), disabled: !ws.vaultRoot, action: ajustes("integracion") },
  ];
}

export function barra(): { label: string; items: () => MenuItem[] }[] {
  return [
    { label: t("Archivo"), items: archivo },
    { label: t("Edición"), items: edicion },
    { label: t("Insertar"), items: insertar },
    { label: t("Formato"), items: () => formatItems(nota()) },
    { label: t("Estudio"), items: estudio },
    { label: t("Ver"), items: ver },
    { label: t("Ayuda"), items: ayuda },
  ];
}
