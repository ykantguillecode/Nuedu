import type { EditorView } from "@codemirror/view";
import { bold, italic, strikethrough, inlineCode, bulletList, numberedList, taskList, quote, heading, codeBlock, link, image, inlineMath, displayMath } from "./editorCommands";
import type { Node } from "./api";
import { ws, type Tab } from "./workspace.svelte";

export type MenuItem = {
  label?: string;
  hint?: string;
  separator?: boolean;
  danger?: boolean;
  disabled?: boolean;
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
  return e === "instituto" ? { uno: "Trimestre", varios: "Trimestres" }
    : e === "libre" ? { uno: "Tema", varios: "Temas" }
    : { uno: "Parcial", varios: "Parciales" };
}

export function exportMenu(path: string): MenuItem[] {
  const name = path.split("/").pop()!.replace(/\.md$/, "");
  return [
    { label: "Exportar como PDF…", action: () => ws.exportPdfNote(path) },
    { label: "Exportar como HTML…", action: () => ws.exportPath(path, "html", name) },
    { label: "Exportar como Markdown…", action: () => ws.exportPath(path, "md", name) },
  ];
}

export function newMenu(): MenuItem[] {
  const off = !ws.vaultRoot;
  const dir = ws.targetDir && ws.targetDir !== ws.vaultRoot ? ` en «${ws.targetDir.split("/").pop()}»` : "";
  return [
    { label: `Nota${dir}`, disabled: off, action: () => ws.newNote() },
    ...(ws.has("asignaturas") ? [{ label: "Asignatura", disabled: off, action: () => ws.newSubject() }] : []),
    ...(ws.has("importarPdf") ? [{ label: `Importar PDF${dir}…`, disabled: off, action: () => ws.importPdf() }] : []),
  ];
}

function assignItems(n: Node): MenuItem[] {
  if (!ws.has("asignaturas") || !ws.subjects.length) return [];
  const current = n.subject ? ws.subjectById(n.subject) : undefined;
  return [
    ...(current?.parciales ?? []).filter((p) => p.id !== n.parcial)
      .map((p) => ({ label: `Mover a «${p.nombre}»`, action: () => ws.assignNote(n.path, current!.id, p.id) })),
    ...ws.subjects.filter((s) => s.id !== n.subject)
      .map((s) => ({ label: `Asignar a ${s.nombre}`, action: () => ws.assignNote(n.path, s.id) })),
    ...(n.subject ? [{ label: "Quitar de la asignatura", action: () => ws.assignNote(n.path, null) }] : []),
    sep,
  ];
}

// ---------- árbol de archivos ----------

export function nodeMenu(n: Node, depth: number): MenuItem[] {
  const label = n.name.replace(/\.md$/, "");
  const iconItems: MenuItem[] = [
    { label: "Cambiar icono…", action: () => ws.chooseIcon(n.path, n.is_dir, n.icon) },
    ...(n.icon ? [{ label: "Quitar icono", action: () => ws.setIcon(n.path, n.is_dir, null) }] : []),
  ];
  const star: MenuItem[] = ws.has("favoritos")
    ? [{ label: ws.favorites.includes(n.path) ? "Quitar de favoritos" : "Añadir a favoritos", action: () => ws.toggleFavorite(n.path) }]
    : [];
  if (!n.is_dir) {
    return [
      { label: "Abrir", action: () => ws.open(n.path) },
      ...star,
      sep,
      ...assignItems(n),
      { label: "Mover a…", action: () => ws.moveWithPicker(n.path) },
      { label: "Renombrar…", action: () => ws.renameEntry(n) },
      ...iconItems,
      sep,
      ...exportMenu(n.path),
      sep,
      { label: "Mover a la papelera", danger: true, action: () => ws.deleteEntry(n) },
    ];
  }
  const expand = () => (ws.expanded[n.path] = true);
  const subject = ws.has("asignaturas") ? ws.findSubject(n.path) : undefined;
  return [
    ...(subject ? [{ label: "Abrir inicio de la asignatura", action: () => ws.openHome(subject.id) }, sep] : []),
    { label: "Nueva nota", action: () => { expand(); return ws.newNote(n.path); } },
    { label: depth === 0 ? "Nueva subcarpeta" : "Nueva carpeta", action: () => { expand(); return ws.newDir(n); } },
    ...(ws.has("importarPdf") ? [{ label: "Importar PDF aquí…", action: () => { expand(); return ws.importPdf(n.path); } }] : []),
    { label: "Exportar carpeta como PDF…", action: () => ws.exportPdfDir(n.path) },
    ...star,
    sep,
    { label: "Mover a…", action: () => ws.moveWithPicker(n.path) },
    { label: "Renombrar…", action: () => ws.renameEntry(n) },
    ...iconItems,
    { label: "Mover a la papelera", danger: true, action: () => ws.deleteEntry(n) },
  ];
}


// ---------- hueco vacío del árbol ----------
export function rootMenu(): MenuItem[] {
  return [...newMenu(), sep, { label: "Abrir otra carpeta…", action: () => ws.openVault() }];
}

// ---------- pestañas ----------
export function tabMenu(t: Tab): MenuItem[] {
  return [
    ...(t.kind === "note" ? [...exportMenu(t.path), sep] : []),
    { label: "Cerrar", hint: "Ctrl+W", action: () => ws.close(t.id) },
    { label: "Cerrar las demás", disabled: ws.tabs.length < 2, action: () => ws.closeOthers(t.id) },
    { label: "Cerrar todas", action: () => ws.closeAll() },
  ];
}

// ---------- editor ----------
export function editorMenu(view: EditorView): MenuItem[] {
  const sel = view.state.selection.main;
  const has = !sel.empty;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(view.state.sliceDoc(sel.from, sel.to));
      return true;
    } catch {
      ws.status = "No se pudo acceder al portapapeles";
      return false;
    }
  };

  return [
    {
      label: "Cortar",
      disabled: !has,
      action: async () => {
        if (await copy()) view.dispatch({ changes: { from: sel.from, to: sel.to, insert: "" } });
      },
    },
    { label: "Copiar", disabled: !has, action: async () => { await copy(); } },
    {
      label: "Pegar",
      action: async () => {
        try {
          view.dispatch(view.state.replaceSelection(await navigator.clipboard.readText()));
          view.focus();
        } catch {
          ws.status = "Pega con Ctrl+V (portapapeles no disponible)";
        }
      },
    },
    sep,
    { label: "Negrita", hint: "Ctrl+B", action: () => { bold(view); } },
    { label: "Cursiva", hint: "Ctrl+I", action: () => { italic(view); } },
    { label: "Tachado", hint: "Ctrl+Mayús+X", action: () => { strikethrough(view); } },
    { label: "Código en línea", action: () => { inlineCode(view); } },
    sep,
    { label: "Título 1", hint: "Ctrl+Alt+1", action: () => { heading(1)(view); } },
    { label: "Título 2", hint: "Ctrl+Alt+2", action: () => { heading(2)(view); } },
    { label: "Título 3", hint: "Ctrl+Alt+3", action: () => { heading(3)(view); } },
    { label: "Lista con viñetas", hint: "Ctrl+Mayús+8", action: () => { bulletList(view); } },
    { label: "Lista numerada", hint: "Ctrl+Mayús+7", action: () => { numberedList(view); } },
    { label: "Lista de tareas", hint: "Ctrl+Mayús+9", action: () => { taskList(view); } },
    { label: "Cita", action: () => { quote(view); } },
    { label: "Bloque de código", hint: "Ctrl+Alt+C", action: () => { codeBlock(view); } },
    sep,
    { label: "Insertar enlace…", hint: "Ctrl+K", action: () => { link(view); } },
    { label: "Insertar imagen…", action: () => { image(view); } },
    { label: "Fórmula en línea", hint: "Ctrl+Alt+M", action: () => { inlineMath(view); } },
    { label: "Fórmula en bloque", action: () => { displayMath(view); } },
    { label: "Insertar emoji…", action: () => ws.insertEmoji() },
    { label: "Insertar tabla", action: () => ws.insertTable() },
  ];
}