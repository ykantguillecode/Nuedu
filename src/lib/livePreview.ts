// Oculta marcas y dibuja viñetas, casillas, citas, separadores y enlaces, solo en lo visible.
import { ViewPlugin, Decoration, WidgetType, EditorView, type DecorationSet, type ViewUpdate } from "@codemirror/view";
import { ensureSyntaxTree, syntaxTree } from "@codemirror/language";
import type { EditorState, Range } from "@codemirror/state";
import type { SyntaxNode } from "@lezer/common";
import { editorEnv } from "./tables";
import { fmEnd } from "./fmfield";
import { repaint } from "./external";
import { t } from "./i18n.svelte";
import { look } from "./look";

const hide = Decoration.replace({});
const rawTable = Decoration.line({ class: "cm-table-raw" });
const quoteLine = Decoration.line({ class: "cm-quote" });
const linkMarkFor = () => Decoration.mark({ class: "cm-link", attributes: { title: t("Ctrl+clic para abrir") } });
const MARKS = new Set(["EmphasisMark", "CodeMark", "StrikethroughMark", "HeaderMark", "QuoteMark"]);
const SYMBOLS = ["•", "◦", "▪"];

class BulletWidget extends WidgetType {
  constructor(readonly level: number) { super(); }
  eq(o: BulletWidget) { return o.level === this.level; }
  toDOM() {
    const s = document.createElement("span");
    s.className = "cm-bullet";
    s.textContent = SYMBOLS[this.level % SYMBOLS.length];
    return s;
  }
}

class TaskWidget extends WidgetType {
  readonly look = look();
  constructor(readonly checked: boolean) { super(); }
  eq(o: TaskWidget) { return o.checked === this.checked && o.look === this.look; }
  toDOM(view: EditorView) {
    const box = document.createElement("input");
    box.type = "checkbox";
    box.className = "cm-checkbox";
    box.checked = this.checked;
    box.setAttribute("aria-label", t("Tarea completada"));
    box.addEventListener("mousedown", (e) => e.preventDefault());
    box.addEventListener("click", (e) => {
      e.preventDefault();
      const pos = view.posAtDOM(box);
      const m = /\[[ xX]\]/.exec(view.state.sliceDoc(pos, view.state.doc.lineAt(pos).to));
      if (!m) return;
      const from = pos + m.index + 1;
      view.dispatch({ changes: { from, to: from + 1, insert: this.checked ? " " : "x" } });
    });
    return box;
  }
  ignoreEvent() { return true; }
}

class RuleWidget extends WidgetType {
  eq() { return true; }
  toDOM() {
    const s = document.createElement("span");
    s.className = "cm-hr";
    return s;
  }
}

function listDepth(list: SyntaxNode) {
  let depth = 0;
  for (let p = list.parent; p; p = p.parent) {
    if (p.name === "BulletList" || p.name === "OrderedList") depth++;
  }
  return depth;
}

function linkUrl(state: EditorState, node: SyntaxNode): string | null {
  const url = node.name === "URL" ? node : node.getChild("URL");
  return url ? state.sliceDoc(url.from, url.to).replace(/^<|>$/g, "") : null;
}

function build(view: EditorView): { all: DecorationSet; atomic: DecorationSet } {
  const { state } = view;
  const { doc } = state;
  const linkMark = linkMarkFor();
  const out: Range<Decoration>[] = [];
  const atomic: Range<Decoration>[] = [];
  const replace = (from: number, to: number, deco = hide) => {
    const range = deco.range(from, to);
    out.push(range);
    atomic.push(range);
  };
  const active = new Set<number>();
  for (const r of state.selection.ranges) {
    const a = doc.lineAt(r.from).number, z = doc.lineAt(r.to).number;
    if (z - a > 50) {
      // Selección grande (p. ej. Ctrl+A): solo se revela la línea del cursor
      active.add(doc.lineAt(r.head).number);
      continue;
    }
    for (let n = a; n <= z; n++) active.add(n);
  }
  const bodyStart = fmEnd(state);
  const tree = ensureSyntaxTree(state, view.viewport.to, 25) ?? syntaxTree(state);

  // Viñeta o casilla: sustituye desde el principio de línea si solo hay sangría delante
  const listPrefix = (markFrom: number, to: number, depth: number, widget: WidgetType) => {
    const line = doc.lineAt(markFrom);
    const start = state.sliceDoc(line.from, markFrom).trim() === "" ? line.from : markFrom;
    replace(start, to, Decoration.replace({ widget }));
    if (start === line.from) {
      out.push(Decoration.line({
        attributes: { style: `padding-left:${(depth + 1) * 1.5}em;text-indent:-1.5em` },
      }).range(line.from));
    }
  };

  for (const visible of view.visibleRanges) {
    tree.iterate({
      from: visible.from,
      to: visible.to,
      enter: (node) => {
        const name = node.name;
        if (name !== "Document" && node.to <= bodyStart) return false;

        if (name === "Table") {
          const touched = state.selection.ranges.some((r) => r.from <= node.to && r.to >= node.from);
          if (touched) {
            const l1 = doc.lineAt(node.from).number, l2 = doc.lineAt(node.to).number;
            for (let n = l1; n <= l2; n++) out.push(rawTable.range(doc.line(n).from));
          }
          return false;
        }

        const h = /^ATXHeading(\d)$/.exec(name);
        if (h) out.push(Decoration.line({ class: `cm-h${h[1]}` }).range(doc.lineAt(node.from).from));

        if (name === "Blockquote") {
          if (node.node.parent?.name === "Blockquote") return;
          for (let pos = Math.max(node.from, visible.from); pos <= Math.min(node.to, visible.to);) {
            const line = doc.lineAt(pos);
            out.push(quoteLine.range(line.from));
            pos = line.to + 1;
          }
          return;
        }

        if (name === "HorizontalRule") {
          if (!active.has(doc.lineAt(node.from).number)) replace(node.from, node.to, Decoration.replace({ widget: new RuleWidget() }));
          return;
        }

        if (name === "Link" || name === "Autolink") {
          const n = node.node;
          if (!linkUrl(state, n)) return;
          const marks = n.getChildren("LinkMark");
          if (marks.length < 2 || marks[0].to >= marks[1].from) return;
          out.push(linkMark.range(marks[0].to, marks[1].from));
          if (active.has(doc.lineAt(node.from).number) || doc.lineAt(node.from).number !== doc.lineAt(node.to).number) return;
          replace(node.from, marks[0].to);
          replace(marks[1].from, node.to);
          return;
        }

        // URL suelta (GFM): las de enlaces e imágenes ya están cubiertas
        if (name === "URL" && !/^(Link|Image|Autolink|LinkReference)$/.test(node.node.parent?.name ?? "")) {
          out.push(linkMark.range(node.from, node.to));
          return;
        }

        if (name === "TaskMarker") {
          if (active.has(doc.lineAt(node.from).number)) return;
          const item = node.node.parent?.parent;
          const mark = item?.getChild("ListMark");
          const list = item?.parent;
          if (!mark || !list) return;
          const widget = new TaskWidget(state.sliceDoc(node.from + 1, node.from + 2) !== " ");
          if (list.name === "BulletList") listPrefix(mark.from, node.to, listDepth(list), widget);
          else replace(node.from, node.to, Decoration.replace({ widget }));
          return;
        }

        if (name === "ListMark") {
          const list = node.node.parent?.parent;
          if (list?.name !== "BulletList" || node.node.nextSibling?.name === "Task") return;
          if (active.has(doc.lineAt(node.from).number)) return;
          const depth = listDepth(list);
          const end = state.sliceDoc(node.to, node.to + 1) === " " ? node.to + 1 : node.to;
          listPrefix(node.from, end, depth, new BulletWidget(depth));
          return;
        }

        if (!MARKS.has(name)) return;
        if (active.has(doc.lineAt(node.from).number)) return;
        let end = node.to;
        if ((name === "HeaderMark" || name === "QuoteMark") && state.sliceDoc(end, end + 1) === " ") end += 1;
        if (end > node.from) replace(node.from, end);
      },
    });
  }
  return { all: Decoration.set(out, true), atomic: Decoration.set(atomic, true) };
}

const plugin = ViewPlugin.fromClass(
  class {
    deco: ReturnType<typeof build>;
    constructor(v: EditorView) { this.deco = build(v); }
    update(u: ViewUpdate) {
      if (u.docChanged || u.selectionSet || u.viewportChanged || u.transactions.some((tr) => tr.effects.some((e) => e.is(repaint))) || syntaxTree(u.state) !== syntaxTree(u.startState)) {
        this.deco = build(u.view);
      }
    }
  },
  {
    decorations: (v) => v.deco.all,
    provide: (p) => EditorView.atomicRanges.of((v) => v.plugin(p)?.deco.atomic ?? Decoration.none),
  }
);

const openLinks = EditorView.domEventHandlers({
  mousedown(event, view) {
    if (event.button !== 0 || event.shiftKey || !(event.target as HTMLElement).closest(".cm-link")) return false;
    const pos = view.posAtCoords({ x: event.clientX, y: event.clientY });
    if (pos === null) return false;
    // En la línea que se está editando el clic coloca el cursor: allí, Ctrl+clic.
    const line = view.state.doc.lineAt(pos).number;
    const editing = view.hasFocus && view.state.selection.ranges.some((r) => view.state.doc.lineAt(r.head).number === line);
    if (editing && !(event.ctrlKey || event.metaKey)) return false;
    for (const side of [1, -1] as const) {
      for (let n: SyntaxNode | null = syntaxTree(view.state).resolveInner(pos, side); n; n = n.parent) {
        if (n.name !== "Link" && n.name !== "Autolink" && n.name !== "URL") continue;
        const url = linkUrl(view.state, n);
        if (!url) continue;
        event.preventDefault();
        view.state.facet(editorEnv).open(url);
        return true;
      }
    }
    return false;
  },
});

export const livePreview = [plugin, openLinks];
