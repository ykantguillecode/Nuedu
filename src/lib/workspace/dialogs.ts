// Métodos de `ws`: diálogos, menús, emojis e inserciones.
import { api } from "../api";
import { readProps } from "../frontmatter";
import type { MenuItem } from "../menu";
import { findNode } from "./util";
import { t } from "../i18n.svelte";
import type { Workspace, Tab, Dialog } from "../workspace.svelte";

export const dialogs = {
  ask(this: Workspace, label: string, placeholder = "", initial = ""): Promise<string | null> {
    return new Promise((resolve) => {
      this.openDialog({ kind: "prompt", label, placeholder, initial, okText: t("Aceptar"), resolve: resolve as Dialog["resolve"] });
    });
  },

  confirm(this: Workspace, label: string, okText = t("Aceptar")): Promise<boolean> {
    return new Promise((resolve) => {
      this.openDialog({ kind: "confirm", label, placeholder: "", initial: "", okText, resolve: resolve as Dialog["resolve"] });
    });
  },

  /** Uno cada vez: pisar el abierto dejaría su promesa sin resolver. */
  openDialog(this: Workspace, d: Dialog) {
    if (this.dialog) this.dialogQueue.push(d);
    else this.dialog = d;
  },

  answer(this: Workspace, value: string | boolean | null) {
    const d = this.dialog;
    this.dialog = this.dialogQueue.shift() ?? null;
    if (!d) return;
    if (d.kind === "confirm") d.resolve(value === true);
    else d.resolve(typeof value === "string" && value.trim() ? value.trim() : null);
  },

  /** `bar` es el índice del menú de la barra de título, si sale de ella. */
  showMenu(this: Workspace, e: { clientX: number; clientY: number; target?: EventTarget | null }, items: MenuItem[], bar?: number) {
    const from = document.activeElement as HTMLElement | null;
    // Al pasar de un menú a otro se conserva el origen.
    if (from && !from.closest(".menu, [role=menubar]")) {
      this.focusBack = from;
      const sel = window.getSelection();
      this.rangeBack = sel?.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
    }
    let { clientX: x, clientY: y } = e;
    // Mayús+F10 no trae posición: bajo el elemento enfocado.
    if (!x && !y && e.target instanceof Element) ({ left: x, bottom: y } = e.target.getBoundingClientRect());
    const h = items.reduce((n, i) => n + (i.separator ? 9 : 28), 12);
    this.menu = {
      x: Math.max(4, Math.min(x, window.innerWidth - 232)),
      y: bar !== undefined ? y : Math.max(4, Math.min(y, window.innerHeight - h - 8)),
      items,
      bar,
    };
  },

  pickFolder(this: Workspace, path: string): Promise<string | null> {
    return new Promise((resolve) => { this.picker = { path, resolve }; });
  },

  answerPicker(this: Workspace, v: string | null) {
    const p = this.picker;
    this.picker = null;
    p?.resolve(v);
  },

  pickEmoji(this: Workspace, current = "", allowRemove = false): Promise<string | null> {
    return new Promise((resolve) => { this.emoji = { current, allowRemove, resolve }; });
  },

  answerEmoji(this: Workspace, v: string | null) {
    const e = this.emoji;
    this.emoji = null;
    e?.resolve(v);
  },

  async insertEmoji(this: Workspace) {
    const v = this.view;
    if (!v) return;
    const e = await this.pickEmoji();
    if (!e) return;
    v.dispatch(v.state.replaceSelection(e));
    v.focus();
  },

  async chooseIcon(this: Workspace, path: string, isDir: boolean, current: string | null) {
    const e = await this.pickEmoji(current ?? "", !!current);
    if (e === null) return;
    await this.setIcon(path, isDir, e || null);
  },

  async setIcon(this: Workspace, path: string, isDir: boolean, emoji: string | null) {
    await this.run(async () => {
      if (isDir) await api.metaWrite(path, "icon.txt", emoji ?? "");
      else await this.editNote(path, [["icono", emoji]]);
      const node = findNode(this.tree, path);
      if (node) node.icon = emoji;
    });
  },

  iconOf(this: Workspace, tab: Tab): string {
    if (tab.kind === "note") return readProps(tab.content).icono || this.nodesByPath.get(tab.path)?.icon || "";
    if (tab.kind === "file") return this.nodesByPath.get(tab.path)?.icon || "";
    return tab.kind === "home" ? this.nodesByPath.get(this.folderOf(tab.path) ?? "")?.icon || "" : "";
  },

  insertTable(this: Workspace, rows = 3, cols = 3) {
    const v = this.view;
    if (!v) return;
    const head = "| " + Array.from({ length: cols }, (_, i) => t("Columna {n}", { n: i + 1 })).join(" | ") + " |";
    const sep = "| " + Array(cols).fill("---").join(" | ") + " |";
    const row = "|" + "    |".repeat(cols);
    const table = [head, sep, ...Array(rows).fill(row)].join("\n");
    const line = v.state.doc.lineAt(v.state.selection.main.head);
    const filled = line.text.trim() !== "";
    const prefix = filled ? "\n\n" : "";
    const at = filled ? line.to : line.from;
    v.dispatch({
      changes: { from: at, insert: `${prefix}${table}\n` },
      selection: { anchor: at + prefix.length + 2 },
      scrollIntoView: true,
    });
    v.focus();
  },
};
