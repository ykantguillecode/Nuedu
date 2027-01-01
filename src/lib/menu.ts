import type { EditorView } from "@codemirror/view";
import { bold, italic, strikethrough, inlineCode, bulletList, numberedList, taskList, quote, heading, codeBlock, link, image, inlineMath, displayMath } from "./editorCommands";
import type { Node } from "./api";
import type { Ambito } from "./api/estudio";
import { anadirArchivo } from "./features/archivos";
import { guardarArticulo } from "./features/articulos";
import { guardarSeleccion } from "./features/escritorio";
import { insertarLienzo } from "./features/lienzo";
import { exportarSvg } from "./features/esquema";
import { examinar, repasar } from "./features/estudio";
import { capturar } from "./features/ocr";
import { pluginItems } from "./features/plugins";
import { t } from "./i18n.svelte";
import { ws, type Tab } from "./workspace.svelte";

export type MenuItem = {
  label?: string;
  hint?: string;
  separator?: boolean;
  danger?: boolean;
  disabled?: boolean;
  /** Con valor, el elemento es una casilla (o, con `radio`, una opción). */
  checked?: boolean;
  radio?: boolean;
  action?: () => void | Promise<void>;
};

const sep: MenuItem = { separator: true };

// Acción de Svelte: use:contextmenu={() => items}
export function contextmenu(node: HTMLElement, getItems: () => MenuItem[]) {
  const h = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    ws.showMenu(e, getItems());
  };
  node.addEventListener("contextmenu", h);
  return { destroy: () => node.removeEventListener("contextmenu", h) };
}

/** Abre un menú desde un botón (sin que el mismo clic lo cierre). */
export function popup(e: MouseEvent, items: MenuItem[]) {
  e.stopPropagation();
  ws.showMenu(e, items);
}

/** Cómo se llaman los periodos de una asignatura según los estudios. */
export function periodo() {
  const e = ws.config?.estudios ?? "universidad";
  return e === "instituto" ? { uno: t("Trimestre"), varios: t("Trimestres") }
    : e === "libre" ? { uno: t("Tema"), varios: t("Temas") }
    : { uno: t("Parcial"), varios: t("Parciales") };
}

export function exportMenu(path: string): MenuItem[] {
  const name = path.split("/").pop()!.replace(/\.md$/, "");
  return [
    { label: t("Exportar como PDF…"), action: () => ws.exportPdfNote(path) },
    { label: t("Exportar como HTML…"), action: () => ws.exportPath(path, "html", name) },
    { label: t("Exportar como Markdown…"), action: () => ws.exportPath(path, "md", name) },
    ...(ws.has("esquema") ? [{ label: t("Exportar esquema como SVG…"), action: () => exportarSvg(path) }] : []),
  ];
}

export function newMenu(): MenuItem[] {
  const off = !ws.vaultRoot;
  const dir = ws.targetDir && ws.targetDir !== ws.vaultRoot ? t(" en «{carpeta}»", { carpeta: ws.targetDir.split("/").pop() }) : "";
  return [
    { label: t("Nota") + dir, disabled: off, action: () => ws.newNote() },
    ...(ws.has("asignaturas") ? [{ label: t("Asignatura"), disabled: off, action: () => ws.newSubject() }] : []),
    ...(ws.has("importarPdf") ? [{ label: `${t("Importar PDF")}${dir}…`, disabled: off, action: () => ws.importPdf() }] : []),
    { label: t("Lienzo"), disabled: ws.active?.kind !== "note", action: () => insertarLienzo() },
    { label: t("Añadir archivo…"), disabled: off, action: () => anadirArchivo() },
    { label: t("Guardar artículo (DOI/PubMed)…"), disabled: off, action: () => guardarArticulo() },
    { label: t("Capturar texto de la pantalla"), disabled: off, action: () => capturar() },
  ];
}

function assignItems(n: Node): MenuItem[] {
  if (!ws.has("asignaturas") || !ws.subjects.length) return [];
  const current = n.subject ? ws.subjectById(n.subject) : undefined;
  return [
    ...(current?.parciales ?? []).filter((p) => p.id !== n.parcial)
      .map((p) => ({ label: t("Mover a «{nombre}»", { nombre: p.nombre }), action: () => ws.assignNote(n.path, current!.id, p.id) })),
    ...ws.subjects.filter((s) => s.id !== n.subject)
      .map((s) => ({ label: t("Asignar a {nombre}", { nombre: s.nombre }), action: () => ws.assignNote(n.path, s.id) })),
    ...(n.subject ? [{ label: t("Quitar de la asignatura"), action: () => ws.assignNote(n.path, null) }] : []),
    sep,
  ];
}

export function studyItems(ambito: Ambito, nombre: string): MenuItem[] {
  if (!ws.has("repaso")) return [];
  return [
    { label: t("Repasar tarjetas"), action: () => repasar(ambito, nombre) },
    { label: t("Simular examen"), action: () => examinar(ambito, nombre) },
  ];
}

// ---------- árbol de archivos ----------

export function nodeMenu(n: Node, depth: number): MenuItem[] {
  const iconItems: MenuItem[] = [
    { label: t("Cambiar icono…"), action: () => ws.chooseIcon(n.path, n.is_dir, n.icon) },
    ...(n.icon ? [{ label: t("Quitar icono"), action: () => ws.setIcon(n.path, n.is_dir, null) }] : []),
  ];
  const star: MenuItem[] = ws.has("favoritos")
    ? [{ label: ws.favorites.includes(n.path) ? t("Quitar de favoritos") : t("Añadir a favoritos"), action: () => ws.toggleFavorite(n.path) }]
    : [];
  if (!n.is_dir) {
    // Solo las notas tienen frontmatter: ni asignar, ni icono, ni exportar en lo demás.
    const isNote = /\.md$/i.test(n.name);
    return [
      { label: t("Abrir"), action: () => ws.open(n.path) },
      ...star,
      ...(isNote ? studyItems({ tipo: "nota", path: n.path }, n.name.replace(/\.md$/, "")) : []),
      sep,
      ...(isNote ? assignItems(n) : []),
      { label: t("Mover a…"), action: () => ws.moveWithPicker(n.path) },
      { label: t("Renombrar…"), action: () => ws.renameEntry(n) },
      ...(isNote ? [...iconItems, sep, ...exportMenu(n.path)] : []),
      sep,
      { label: t("Mover a la papelera"), danger: true, action: () => ws.deleteEntry(n) },
    ];
  }
  const expand = () => (ws.expanded[n.path] = true);
  const subject = ws.has("asignaturas") ? ws.findSubject(n.path) : undefined;
  return [
    ...(subject ? [{ label: t("Abrir inicio de la asignatura"), action: () => ws.openHome(subject.id) }, sep] : []),
    { label: t("Nueva nota"), action: () => { expand(); return ws.newNote(n.path); } },
    { label: depth === 0 ? t("Nueva subcarpeta") : t("Nueva carpeta"), action: () => { expand(); return ws.newDir(n); } },
    ...(ws.has("importarPdf") ? [{ label: t("Importar PDF aquí…"), action: () => { expand(); return ws.importPdf(n.path); } }] : []),
    { label: t("Añadir archivo…"), action: () => { expand(); return anadirArchivo(n.path); } },
    ...(subject ? studyItems({ tipo: "asignatura", id: subject.id }, subject.nombre) : []),
    { label: t("Exportar carpeta como PDF…"), action: () => ws.exportPdfDir(n.path) },
    ...star,
    sep,
    { label: t("Mover a…"), action: () => ws.moveWithPicker(n.path) },
    { label: t("Renombrar…"), action: () => ws.renameEntry(n) },
    ...iconItems,
    { label: t("Mover a la papelera"), danger: true, action: () => ws.deleteEntry(n) },
  ];
}


// ---------- hueco vacío del árbol ----------
export function rootMenu(): MenuItem[] {
  const study = ws.vaultRoot ? studyItems({ tipo: "boveda" }, ws.vaultName) : [];
  return [...newMenu(), sep, ...study, { label: t("Abrir otra carpeta…"), action: () => ws.openVault() }];
}

// ---------- pestañas ----------
export function tabMenu(tab: Tab): MenuItem[] {
  return [
    ...(tab.kind === "note" ? [...exportMenu(tab.path), sep] : []),
    { label: t("Cerrar"), hint: "Ctrl+W", action: () => ws.close(tab.id) },
    { label: t("Cerrar las demás"), disabled: ws.tabs.length < 2, action: () => ws.closeOthers(tab.id) },
    { label: t("Cerrar todas"), action: () => ws.closeAll() },
  ];
}

// ---------- editor ----------

const MAPA = ["```grafica", "tipo: barras", "titulo: {titulo}", "x: A, B, C", "{serie}: 3, 5, 4", "```"];

/** Gráfica de ejemplo en líneas propias, con el formato que lee `chart.ts`. */
function grafica(view: EditorView) {
  const line = view.state.doc.lineAt(view.state.selection.main.head);
  const filled = line.text.trim() !== "";
  const body = MAPA.join("\n").replace("{titulo}", t("Ejemplo")).replace("{serie}", t("Serie"));
  const insert = `${filled ? "\n\n" : ""}${body}\n`;
  const at = filled ? line.to : line.from;
  view.dispatch({ changes: { from: at, insert }, selection: { anchor: at + insert.length }, scrollIntoView: true });
  view.focus();
}

type Command = (view: EditorView) => unknown;

/** Sin editor (`view` null) las órdenes salen desactivadas. */
function on(view: EditorView | null) {
  return (label: string, command: Command, hint?: string): MenuItem => ({ label, hint, disabled: !view, action: () => { command(view!); } });
}

export function formatItems(view: EditorView | null): MenuItem[] {
  const item = on(view);
  return [
    item(t("Negrita"), bold, "Ctrl+B"),
    item(t("Cursiva"), italic, "Ctrl+I"),
    item(t("Tachado"), strikethrough, "Ctrl+Mayús+X"),
    item(t("Código en línea"), inlineCode),
    sep,
    item(t("Título 1"), heading(1), "Ctrl+Alt+1"),
    item(t("Título 2"), heading(2), "Ctrl+Alt+2"),
    item(t("Título 3"), heading(3), "Ctrl+Alt+3"),
    item(t("Lista con viñetas"), bulletList, "Ctrl+Mayús+8"),
    item(t("Lista numerada"), numberedList, "Ctrl+Mayús+7"),
    item(t("Lista de tareas"), taskList, "Ctrl+Mayús+9"),
    item(t("Cita"), quote, "Ctrl+Mayús+."),
  ];
}

export function insertItems(view: EditorView | null): MenuItem[] {
  const item = on(view);
  return [
    item(t("Insertar enlace…"), link, "Ctrl+K"),
    item(t("Insertar imagen…"), image, "Ctrl+Alt+I"),
    item(t("Insertar tabla"), () => ws.insertTable()),
    item(t("Fórmula en línea"), inlineMath, "Ctrl+Alt+M"),
    item(t("Fórmula en bloque"), displayMath),
    item(t("Bloque de código"), codeBlock, "Ctrl+Alt+C"),
    item(t("Insertar emoji…"), () => ws.insertEmoji()),
    item(t("Insertar gráfica"), grafica),
    item(t("Insertar lienzo"), () => insertarLienzo()),
  ];
}

export function editorMenu(view: EditorView): MenuItem[] {
  const sel = view.state.selection.main;
  const has = !sel.empty;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(view.state.sliceDoc(sel.from, sel.to));
      return true;
    } catch {
      ws.status = t("No se pudo acceder al portapapeles");
      return false;
    }
  };

  return [
    {
      label: t("Cortar"),
      disabled: !has,
      action: async () => {
        if (await copy()) view.dispatch({ changes: { from: sel.from, to: sel.to, insert: "" } });
      },
    },
    { label: t("Copiar"), disabled: !has, action: async () => { await copy(); } },
    { label: t("Guardar selección como nota nueva…"), disabled: !has, action: () => guardarSeleccion(view.state.sliceDoc(sel.from, sel.to)) },
    {
      label: t("Pegar"),
      action: async () => {
        try {
          view.dispatch(view.state.replaceSelection(await navigator.clipboard.readText()));
          view.focus();
        } catch {
          ws.status = t("Pega con Ctrl+V (portapapeles no disponible)");
        }
      },
    },
    sep,
    ...formatItems(view),
    sep,
    ...insertItems(view),
    ...pluginItems(),
  ];
}
