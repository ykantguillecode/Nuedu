// Localización y dibujo de fórmulas. Las decoraciones las pone blocks.ts.
import katex from "katex";
import { WidgetType } from "@codemirror/view";
import { t } from "./i18n.svelte";
import { look } from "./look";

export type Formula = { from: number; to: number; tex: string; display: boolean };

const FENCE = /^[ \t]*\$\$[ \t]*$/;
const INLINE = /\$(?!\$)(?!\s)([^$\n]*?\S)\$(?!\$)/g;

function isEscaped(text: string, index: number) {
  let slashes = 0;
  for (let i = index - 1; i >= 0 && text[i] === "\\"; i--) slashes++;
  return slashes % 2 === 1;
}

/** Recorre línea a línea (sin concatenar el documento). `offset` es la posición de la primera línea. */
export function findMath(lines: Iterable<string>, offset = 0, skip: (from: number, to: number) => boolean = () => false): Formula[] {
  const found: Formula[] = [];
  let open = -1, body: string[] = [];
  for (const line of lines) {
    const end = offset + line.length;
    if (open >= 0 && FENCE.test(line)) {
      const tex = body.join("\n").trim();
      if (tex) found.push({ from: open, to: end, tex, display: true });
      open = -1;
    } else if (open >= 0 && line.trim()) {
      body.push(line);
    } else {
      open = -1; // una línea en blanco cancela un $$ sin cerrar
      if (line.includes("$")) {
        if (FENCE.test(line)) {
          if (!skip(offset, end)) { open = offset; body = []; }
        } else {
          for (const m of line.matchAll(INLINE)) {
            const from = offset + m.index, to = from + m[0].length;
            if (!isEscaped(line, m.index) && !skip(from, to)) found.push({ from, to, tex: m[1], display: false });
          }
        }
      }
    }
    offset = end + 1;
  }
  return found;
}

function renderMath(element: HTMLElement, tex: string, display: boolean) {
  try {
    element.innerHTML = katex.renderToString(tex, {
      displayMode: display,
      throwOnError: false,
      output: "htmlAndMathml",
      trust: false,
    });
  } catch {
    element.textContent = tex;
    element.classList.add("cm-math-error");
  }
}

export class MathWidget extends WidgetType {
  readonly look = look();
  constructor(readonly tex: string, readonly display: boolean) { super(); }
  eq(other: MathWidget) { return other.look === this.look && other.tex === this.tex && other.display === this.display; }

  toDOM() {
    const element = document.createElement(this.display ? "div" : "span");
    element.className = this.display ? "cm-math cm-math-display" : "cm-math cm-math-inline";
    element.setAttribute("aria-label", t("Fórmula matemática: {tex}", { tex: this.tex }));
    renderMath(element, this.tex, this.display);
    return element;
  }

  ignoreEvent() { return false; }
}
