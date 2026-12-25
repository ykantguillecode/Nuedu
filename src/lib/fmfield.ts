import { Decoration, EditorView, WidgetType, type DecorationSet } from "@codemirror/view";
import { StateField, type EditorState, type Range } from "@codemirror/state";

const DELIM = /^---[ \t]*$/;

/** Posición donde empieza el cuerpo (0 sin frontmatter). Solo lee las líneas de la cabecera. */
export function fmEnd(state: EditorState): number {
  const { doc } = state;
  if (doc.sliceString(0, 3) !== "---" || !DELIM.test(doc.line(1).text)) return 0;
  for (let n = 2; n <= doc.lines; n++) {
    const line = doc.line(n);
    if (DELIM.test(line.text)) return Math.min(line.to + 1, doc.length);
  }
  return 0;
}

class HiddenFm extends WidgetType {
  eq() { return true; }
  toDOM() {
    const d = document.createElement("div");
    d.className = "cm-fm-hidden";
    return d;
  }
  ignoreEvent() { return true; }
}
const rawLine = Decoration.line({ class: "cm-fm-raw" });

function build(state: EditorState): DecorationSet {
  const bodyStart = fmEnd(state);
  if (!bodyStart) return Decoration.none;
  const end = state.sliceDoc(bodyStart - 1, bodyStart) === "\n" ? bodyStart - 1 : bodyStart;
  // Solo cuenta el extremo móvil: una selección que cruza (Ctrl+A) no revela el frontmatter
  const touched = state.selection.ranges.some((r) => r.head <= end);
  if (touched) {
    const out: Range<Decoration>[] = [];
    const last = state.doc.lineAt(end).number;
    for (let n = 1; n <= last; n++) out.push(rawLine.range(state.doc.line(n).from));
    return Decoration.set(out);
  }
  return Decoration.set([Decoration.replace({ widget: new HiddenFm(), block: true }).range(0, end)]);
}

export const frontmatterField = StateField.define<DecorationSet>({
  create: build,
  update(value, tr) {
    return tr.docChanged || tr.selection ? build(tr.state) : value;
  },
  provide: (f) => EditorView.decorations.from(f),
});
