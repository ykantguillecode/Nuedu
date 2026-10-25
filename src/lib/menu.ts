import type { EditorView } from "@codemirror/view";
import type { Node } from "./api";
import { ws, findNode, type Tab } from "./workspace.svelte";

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

// ---------- árbol de archivos ----------

export function nodeMenu(n: Node, depth: number): MenuItem[] {
  const label = n.name.replace(/\.md$/, "");
  const iconItems: MenuItem[] = [
    { label: "Cambiar icono…", action: () => ws.chooseIcon(n.path, n.is_dir, n.icon) },
    ...(n.icon ? [{ label: "Quitar icono", action: () => ws.setIcon(n.path, n.is_dir, null) }] : []),
  ];
  if (!n.is_dir) {
    const parentPath = n.path.slice(0, n.path.lastIndexOf("/"));
    const parent = findNode(ws.tree, parentPath);
    const loose = !!parent && parentPath.slice(0, parentPath.lastIndexOf("/")) === ws.vaultRoot;
    const parciales = loose ? parent!.children.filter((c) => c.is_dir) : [];
    return [
      { label: "Abrir", action: () => ws.open(n.path) },
      sep,
      ...parciales.map((p) => ({ label: `Asignar a «${p.name}»`, action: () => ws.moveEntry(n.path, p.path) })),
      ...(parciales.length ? [sep] : []),
      { label: "Mover a…", action: () => ws.moveWithPicker(n.path) },
      { label: "Renombrar…", action: () => ws.renameEntry(n) },
      ...iconItems,
      sep,
      { label: "Exportar como Markdown…", action: () => ws.exportPath(n.path, "md", label) },
      { label: "Exportar como HTML…", action: () => ws.exportPath(n.path, "html", label) },
      sep,
      { label: "Mover a la papelera", danger: true, action: () => ws.deleteEntry(n) },
    ];
  }
  const expand = () => (ws.expanded[n.path] = true);
  return [
    ...(depth === 0 ? [{ label: "Abrir inicio de la asignatura", action: () => ws.openHome(n.path) }, sep] : []),
    { label: "Nueva nota", action: () => { expand(); return ws.newNote(n.path); } },
    { label: depth === 0 ? "Nuevo parcial" : "Nueva carpeta", action: () => { expand(); return ws.newDir(n); } },
    { label: "Importar PDF aquí…", action: () => { expand(); return ws.importPdf(n.path); } },
    sep,
    { label: "Mover a…", action: () => ws.moveWithPicker(n.path) },
    { label: "Renombrar…", action: () => ws.renameEntry(n) },
    ...iconItems,
    { label: "Mover a la papelera", danger: true, action: () => ws.deleteEntry(n) },
  ];
}


// ---------- hueco vacío del árbol ----------
export function rootMenu(): MenuItem[] {
  const off = !ws.vaultRoot;
  return [
    { label: "Nueva asignatura", disabled: off, action: () => ws.newSubject() },
    { label: "Nueva nota aquí", disabled: off, action: () => ws.newNote() },
    { label: "Importar PDF…", disabled: off, action: () => ws.importPdf() },
    sep,
    { label: "Abrir otra carpeta…", action: () => ws.openVault() },
  ];
}

// ---------- pestañas ----------
export function tabMenu(t: Tab): MenuItem[] {
  return [
    { label: "Cerrar", hint: "Ctrl+W", action: () => ws.close(t.id) },
    { label: "Cerrar las demás", disabled: ws.tabs.length < 2, action: () => ws.closeOthers(t.id) },
    { label: "Cerrar todas", action: () => ws.closeAll() },
  ];
}

// ---------- editor ----------
function wrap(view: EditorView, mark: string) {
  const { from, to } = view.state.selection.main;
  view.dispatch({
    changes: [{ from, insert: mark }, { from: to, insert: mark }],
    selection: { anchor: from + mark.length, head: to + mark.length },
  });
  view.focus();
}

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
    { label: "Negrita", hint: "**", action: () => wrap(view, "**") },
    { label: "Cursiva", hint: "*", action: () => wrap(view, "*") },
    { label: "Código", hint: "`", action: () => wrap(view, "`") },
    { label: "Tachado", hint: "~~", action: () => wrap(view, "~~") },
    sep,
    { label: "Insertar emoji…", action: () => ws.insertEmoji() },
    { label: "Insertar emoji…", action: () => ws.insertEmoji() },
    { label: "Insertar tabla", action: () => ws.insertTable() },
  ];
}