import { ViewPlugin, Decoration, WidgetType, EditorView, type DecorationSet, type ViewUpdate } from "@codemirror/view";
import { ensureSyntaxTree, syntaxTree } from "@codemirror/language";
import type { Range } from "@codemirror/state";


const hide = Decoration.replace({});
const rawTable = Decoration.line({ class: "cm-table-raw" });
const MARKS = new Set(["EmphasisMark", "CodeMark", "StrikethroughMark", "HeaderMark"]);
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


function build(view: EditorView): DecorationSet {
  const { state } = view;
  const out: Range<Decoration>[] = [];
  const active = new Set<number>();
  for (const r of state.selection.ranges) {
    const a = state.doc.lineAt(r.from).number, z = state.doc.lineAt(r.to).number;
    if (z - a > 50) {
      // Selección grande (p. ej. Ctrl+A): solo se revela la línea del cursor
      active.add(state.doc.lineAt(r.head).number);
      continue;
    }
    for (let n = a; n <= z; n++) active.add(n);
  }


  // Todo el documento (no solo lo visible): las alturas de línea deben ser coherentes
  const tree = ensureSyntaxTree(state, state.doc.length, 100) ?? syntaxTree(state);
  tree.iterate({
    enter: (node) => {
      const name = node.name;


      if (name === "Table") {
        const touched = state.selection.ranges.some((r) => r.from <= node.to && r.to >= node.from);
        if (touched) {
          const l1 = state.doc.lineAt(node.from).number, l2 = state.doc.lineAt(node.to).number;
          for (let n = l1; n <= l2; n++) out.push(rawTable.range(state.doc.line(n).from));
        }
        return false;
      }


      const h = /^ATXHeading(\d)$/.exec(name);
      if (h) out.push(Decoration.line({ class: `cm-h${h[1]}` }).range(state.doc.lineAt(node.from).from));


      if (name === "ListMark") {
        const list = node.node.parent?.parent;
        if (list?.name !== "BulletList") return;
        const line = state.doc.lineAt(node.from);
        if (active.has(line.number)) return;
        let depth = 0;
        for (let p = list.parent; p; p = p.parent) {
          if (p.name === "BulletList" || p.name === "OrderedList") depth++;
        }
        const start = state.sliceDoc(line.from, node.from).trim() === "" ? line.from : node.from;
        const end = state.sliceDoc(node.to, node.to + 1) === " " ? node.to + 1 : node.to;
        out.push(Decoration.replace({ widget: new BulletWidget(depth) }).range(start, end));
        if (start === line.from) {
          out.push(
            Decoration.line({
              attributes: { style: `padding-left:${(depth + 1) * 1.5}em;text-indent:-1.5em` },
            }).range(line.from)
          );
        }
        return;
      }


      if (!MARKS.has(name)) return;
      if (active.has(state.doc.lineAt(node.from).number)) return;
      let end = node.to;
      if (name === "HeaderMark" && state.sliceDoc(end, end + 1) === " ") end += 1;
      if (end > node.from) out.push(hide.range(node.from, end));
    },
  });
  return Decoration.set(out, true);
}


export const livePreview = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(v: EditorView) { this.decorations = build(v); }
    update(u: ViewUpdate) {
      if (u.docChanged || u.selectionSet || syntaxTree(u.state) !== syntaxTree(u.startState)) {
        this.decorations = build(u.view);
      }
    }
  },
  {
    decorations: (v) => v.decorations,
    provide: (p) => EditorView.atomicRanges.of((v) => v.plugin(p)?.decorations ?? Decoration.none),
  }
);