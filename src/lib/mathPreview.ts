import katex from "katex";
import { splitFm } from "./frontmatter";
import { ensureSyntaxTree, syntaxTree } from "@codemirror/language";
import { Decoration, EditorView, WidgetType, type DecorationSet } from "@codemirror/view";
import { StateField, type EditorState, type Range } from "@codemirror/state";

type Formula = { from: number; to: number; tex: string; display: boolean };

class MathWidget extends WidgetType {
  constructor(readonly tex: string, readonly display: boolean) { super(); }
  eq(other: MathWidget) { return other.tex === this.tex && other.display === this.display; }

  toDOM() {
    const element = document.createElement(this.display ? "div" : "span");
    element.className = this.display ? "cm-math cm-math-display" : "cm-math cm-math-inline";
    element.setAttribute("aria-label", `Fórmula matemática: ${this.tex}`);
    try {
      element.innerHTML = katex.renderToString(this.tex, {
        displayMode: this.display,
        throwOnError: false,
        output: "htmlAndMathml",
        trust: false,
      });
    } catch {
      element.textContent = this.tex;
      element.classList.add("cm-math-error");
    }
    return element;
  }

  ignoreEvent() { return false; }
}

function isEscaped(text: string, index: number) {
  let slashes = 0;
  for (let i = index - 1; i >= 0 && text[i] === "\\"; i--) slashes++;
  return slashes % 2 === 1;
}

function protectedRanges(state: EditorState) {
  const ranges: { from: number; to: number }[] = [];
  const tree = ensureSyntaxTree(state, state.doc.length, 100) ?? syntaxTree(state);
  tree.iterate({
    enter(node) {
      if (node.name === "FencedCode" || node.name === "InlineCode") {
        ranges.push({ from: node.from, to: node.to });
        return false;
      }
    },
  });
  return ranges;
}

function intersects(from: number, to: number, ranges: { from: number; to: number }[]) {
  return ranges.some((range) => from < range.to && to > range.from);
}

function formulas(state: EditorState): Formula[] {
  const text = state.doc.toString();
  const bodyStart = splitFm(text).bodyStart;
  const protectedCode = protectedRanges(state);
  const found: Formula[] = [];
  const block = /^[ \t]*\$\$[ \t]*\r?\n([\s\S]*?)^[ \t]*\$\$[ \t]*(?:\r?\n|$)/gm;
  for (const match of text.matchAll(block)) {
    const from = match.index ?? 0;
    const to = from + match[0].length;
    if (from < bodyStart || !match[1].trim() || intersects(from, to, protectedCode)) continue;
    found.push({ from, to, tex: match[1].trim(), display: true });
  }

  const inline = /\$(?!\$)(?!\s)([^$\n]*?\S)\$(?!\$)/g;
  for (const match of text.matchAll(inline)) {
    const from = match.index ?? 0;
    const to = from + match[0].length;
    if (from < bodyStart || isEscaped(text, from) || intersects(from, to, protectedCode)) continue;
    if (found.some((formula) => from < formula.to && to > formula.from)) continue;
    found.push({ from, to, tex: match[1], display: false });
  }
  return found.sort((a, b) => a.from - b.from);
}

function build(state: EditorState): DecorationSet {
  const active = new Set<number>();
  for (const selection of state.selection.ranges) {
    const first = state.doc.lineAt(selection.from).number;
    const last = state.doc.lineAt(selection.to).number;
    for (let line = first; line <= last; line++) active.add(line);
  }

  const out: Range<Decoration>[] = [];
  for (const formula of formulas(state)) {
    const firstLine = state.doc.lineAt(formula.from).number;
    const lastLine = state.doc.lineAt(Math.max(formula.from, formula.to - 1)).number;
    let revealed = false;
    for (let line = firstLine; line <= lastLine; line++) {
      if (active.has(line)) { revealed = true; break; }
    }
    if (revealed) continue;
    out.push(Decoration.replace({
      widget: new MathWidget(formula.tex, formula.display),
      block: formula.display,
    }).range(formula.from, formula.to));
  }
  return Decoration.set(out, true);
}

export const mathPreview = StateField.define<DecorationSet>({
  create: build,
  update(decorations, transaction) {
    if (transaction.docChanged || transaction.selection || syntaxTree(transaction.state) !== syntaxTree(transaction.startState)) {
      return build(transaction.state);
    }
    return decorations;
  },
  provide: (field) => [
    EditorView.decorations.from(field),
    EditorView.atomicRanges.of((view) => view.state.field(field)),
  ],
});
