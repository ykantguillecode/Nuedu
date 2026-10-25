import { Decoration, EditorView, WidgetType, type DecorationSet } from "@codemirror/view";
import { StateField, type EditorState, type Range } from "@codemirror/state";
import { ensureSyntaxTree, syntaxTree } from "@codemirror/language";

const COLS_RE = /^<!--\s*cols:\s*([\d,\s]+?)\s*-->\s*$/;
const MIN_W = 48;
const MAX_W = 520;
const DEF_W = 140;
const CELL_PAD = 28;

const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);

function shrink(w: number[], avail: number): number[] {
  if (avail <= 0 || sum(w) <= avail) return w;
  const f = avail / sum(w);
  const out = w.map((x) => Math.max(MIN_W, Math.floor(x * f)));
  let over = sum(out) - avail;
  for (let k = 0; over > 0 && k < 400; k++) {
    let j = 0;
    out.forEach((x, i) => { if (x > out[j]) j = i; });
    if (out[j] <= MIN_W) break;
    const cut = Math.min(over, out[j] - MIN_W);
    out[j] -= cut;
    over -= cut;
  }
  return out;
}

function parseCols(line: string): number[] | null {
  const m = COLS_RE.exec(line);
  if (!m) return null;
  const w = m[1].split(",").map((x) => parseInt(x, 10)).filter((n) => n > 0);
  return w.length ? w : null;
}

function splitRow(line: string): string[] {
  let s = line.trim();
  if (s.startsWith("|")) s = s.slice(1);
  if (s.endsWith("|") && !s.endsWith("\\|")) s = s.slice(0, -1);
  const cells: string[] = [];
  let cur = "";
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "\\" && s[i + 1] === "|") { cur += "|"; i++; }
    else if (s[i] === "|") { cells.push(cur.trim()); cur = ""; }
    else cur += s[i];
  }
  cells.push(cur.trim());
  return cells;
}

const rowText = (cells: string[]) => "| " + cells.map((c) => c.replace(/\|/g, "\\|")).join(" | ") + " |";

function inline(parent: HTMLElement, text: string) {
  for (const part of text.split(/(\*\*[^*]+\*\*|`[^`]+`|~~[^~]+~~|\*[^*]+\*)/g)) {
    if (!part) continue;
    let el: HTMLElement | null = null;
    if (part.length > 4 && part.startsWith("**") && part.endsWith("**")) { el = document.createElement("strong"); el.textContent = part.slice(2, -2); }
    else if (part.length > 4 && part.startsWith("~~") && part.endsWith("~~")) { el = document.createElement("del"); el.textContent = part.slice(2, -2); }
    else if (part.length > 2 && part.startsWith("`") && part.endsWith("`")) { el = document.createElement("code"); el.textContent = part.slice(1, -1); }
    else if (part.length > 2 && part.startsWith("*") && part.endsWith("*")) { el = document.createElement("em"); el.textContent = part.slice(1, -1); }
    parent.append(el ?? document.createTextNode(part));
  }
}

function cellOffset(line: string, col: number): number {
  const pipes: number[] = [];
  for (let i = 0; i < line.length; i++) if (line[i] === "|" && line[i - 1] !== "\\") pipes.push(i);
  const leading = line.trimStart().startsWith("|");
  const start = leading ? (pipes[col] ?? line.length - 1) + 1 : col === 0 ? 0 : (pipes[col - 1] ?? line.length - 1) + 1;
  return Math.min(start + (line[start] === " " ? 1 : 0), line.length);
}

class TableWidget extends WidgetType {
  constructor(readonly src: string) { super(); }
  eq(o: TableWidget) { return o.src === this.src; }

  // Altura aproximada (barra 24 + relleno 20 + ~38 por fila) para que el mapa de alturas no se desfase
  get estimatedHeight() {
    const rows = this.src.split("\n").filter((l) => !COLS_RE.test(l)).length - 1;
    return 44 + Math.max(1, rows) * 38;
  }

  destroy(dom: HTMLElement) {
    (dom as any)._ro?.disconnect();
  }

  toDOM(view: EditorView) {
    const srcLen = this.src.length;
    const all = this.src.split("\n");
    const saved = parseCols(all[0] ?? "");
    const lines = saved ? all.slice(1) : all;
    const prefix = saved ? all[0].length + 1 : 0;

    const headers = splitRow(lines[0] ?? "");
    const ncols = headers.length;
    let widths: number[] | null = saved
      ? Array.from({ length: ncols }, (_, i) => saved[i] ?? DEF_W)
      : null;

    const aligns = splitRow(lines[1] ?? "").map((c) =>
      c.startsWith(":") && c.endsWith(":") ? "center" : c.endsWith(":") ? "right" : c.startsWith(":") ? "left" : ""
    );

    const wrap = document.createElement("div");
    wrap.className = "cm-table-wrap";
    // Sin márgenes verticales (CodeMirror no los mide): relleno interior
    wrap.style.margin = "0";
    wrap.style.padding = "10px 0";
    const table = document.createElement("table");
    table.className = "cm-table";

    const colgroup = document.createElement("colgroup");
    const cols: HTMLTableColElement[] = headers.map(() => {
      const c = document.createElement("col");
      colgroup.append(c);
      return c;
    });

    // Límite: el menor entre el ancho interior del editor y el de una línea de texto
    const avail = () => {
      const c = view.contentDOM;
      const cs = getComputedStyle(c);
      const inner = c.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
      const line = c.querySelector<HTMLElement>(".cm-line");
      const lw = line ? line.getBoundingClientRect().width : 0;
      const cands = [inner, lw].filter((x) => x > 0);
      return cands.length ? Math.max(0, Math.floor(Math.min(...cands)) - 2) : 0;
    };

    function paint(w: number[]) {
      table.classList.add("cm-table-fixed");
      table.style.tableLayout = "fixed";
      table.style.minWidth = "0";
      table.style.maxWidth = "none";
      w.forEach((x, i) => { if (cols[i]) cols[i].style.width = x + "px"; });
      table.style.width = sum(w) + "px";
    }

    function apply() {
      const limit = avail();
      if (limit > 0) wrap.style.maxWidth = limit + "px";
      if (!widths) {
        table.classList.remove("cm-table-fixed");
        table.style.tableLayout = "";
        table.style.width = "";
        table.style.minWidth = "";
        table.style.maxWidth = "100%";
        cols.forEach((c) => (c.style.width = ""));
        return;
      }
      let shown = shrink(widths, limit);
      paint(shown);
      if (limit > 0) {
        const real = Math.ceil(table.getBoundingClientRect().width);
        if (real > limit + 1) {
          const target = Math.max(MIN_W, sum(shown) - (real - limit) - 1);
          widths = shrink(widths, target);
          shown = shrink(widths, target);
          paint(shown);
        }
      }
    }

    const headRow = table.createTHead().insertRow();

    function ensureFixed() {
      if (widths) return;
      widths = [...headRow.cells].map((th) => Math.max(MIN_W, th.offsetWidth));
      apply();
    }

    function commit(next: number[] | null, newLines: string[] = lines) {
      const base = view.posAtDOM(wrap);
      const final = next ? shrink(next, avail()) : null;
      const text = (final ? `<!-- cols: ${final.join(",")} -->\n` : "") + newLines.join("\n");
      view.dispatch({ changes: { from: base, to: base + srcLen, insert: text } });
    }

    function fit(i: number): number {
      const probe = document.createElement("div");
      probe.className = "cm-table-probe";
      wrap.append(probe);
      let max = MIN_W;
      for (const row of [...table.rows]) {
        const c = row.cells[i];
        if (!c) continue;
        const cs = getComputedStyle(c);
        probe.style.fontWeight = cs.fontWeight;
        probe.style.fontSize = cs.fontSize;
        probe.replaceChildren(
          ...[...c.childNodes]
            .filter((n) => !(n as HTMLElement).classList?.contains("cm-col-resize"))
            .map((n) => n.cloneNode(true))
        );
        max = Math.max(max, probe.offsetWidth + CELL_PAD);
      }
      probe.remove();
      return Math.min(MAX_W, Math.ceil(max));
    }

    function capFor(i: number, wanted: number): number {
      const a = avail();
      if (a <= 0 || !widths) return wanted;
      const others = sum(widths) - widths[i];
      return Math.min(wanted, Math.max(MIN_W, a - others));
    }

    function attachResize(handle: HTMLElement, i: number) {
      handle.addEventListener("pointerdown", (e) => {
        e.stopPropagation();
        ensureFixed();
        widths = shrink(widths!, avail());
        const startX = e.clientX;
        const startW = widths[i];
        let moved = false;
        handle.setPointerCapture(e.pointerId);
        handle.classList.add("active");
        const mv = (ev: PointerEvent) => {
          const wanted = Math.min(MAX_W, Math.max(MIN_W, Math.round(startW + ev.clientX - startX)));
          const w = capFor(i, wanted);
          if (w !== widths![i]) moved = true;
          widths![i] = w;
          apply();
        };
        const up = () => {
          handle.removeEventListener("pointermove", mv);
          handle.removeEventListener("pointerup", up);
          handle.classList.remove("active");
          if (moved) commit(widths);
          view.requestMeasure();
        };
        handle.addEventListener("pointermove", mv);
        handle.addEventListener("pointerup", up);
      });
      handle.addEventListener("dblclick", (e) => {
        e.preventDefault();
        e.stopPropagation();
        ensureFixed();
        widths = shrink(widths!, avail());
        widths[i] = capFor(i, fit(i));
        apply();
        commit(widths);
      });
    }

    headers.forEach((h, i) => {
      const th = document.createElement("th");
      if (aligns[i]) th.style.textAlign = aligns[i];
      inline(th, h);
      const handle = document.createElement("div");
      handle.className = "cm-col-resize";
      handle.title = "Arrastra para cambiar el ancho · doble clic para autoajustar";
      attachResize(handle, i);
      th.append(handle);
      headRow.append(th);
    });
    const body = table.createTBody();
    for (const l of lines.slice(2)) {
      const tr = body.insertRow();
      splitRow(l).forEach((c, i) => {
        const td = tr.insertCell();
        if (aligns[i]) td.style.textAlign = aligns[i];
        inline(td, c);
      });
    }
    table.prepend(colgroup);

    function edit(fn: (head: string[], sep: string[], rows: string[][]) => void, nextW: number[] | null) {
      const head = splitRow(lines[0] ?? "");
      const sep = splitRow(lines[1] ?? "");
      const rows = lines.slice(2).map(splitRow);
      rows.forEach((r) => { while (r.length < head.length) r.push(""); });
      fn(head, sep, rows);
      rows.forEach((r) => { while (r.length < head.length) r.push(""); });
      commit(nextW, [rowText(head), rowText(sep), ...rows.map(rowText)]);
    }

    const tools = document.createElement("div");
    tools.className = "cm-table-tools";
    const tool = (label: string, title: string, fn: () => void) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = label;
      b.title = title;
      b.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); fn(); });
      tools.append(b);
    };
    tool("Autoajustar", "Ajusta cada columna a su contenido", () => {
      ensureFixed();
      widths = shrink(headers.map((_, i) => fit(i)), avail());
      apply();
      commit(widths);
    });
    tool("Igualar", "Reparte el ancho disponible por igual", () => {
      const each = Math.max(MIN_W, Math.floor(avail() / ncols));
      widths = headers.map(() => each);
      apply();
      commit(widths);
    });
    tool("Restablecer", "Quita los anchos fijos", () => commit(null));
    tool("+ Fila", "Añade una fila al final", () =>
      edit((head, _s, rows) => { rows.push(head.map(() => "")); }, widths));
    tool("+ Columna", "Añade una columna al final", () =>
      edit((head, sep, rows) => { head.push(""); sep.push("---"); rows.forEach((r) => r.push("")); },
        widths ? [...widths, DEF_W] : null));

    wrap.append(tools, table);
    apply();

    const ro = new ResizeObserver(() => {
      apply();
      view.requestMeasure();
    });
    ro.observe(wrap);
    ro.observe(view.contentDOM);
    (wrap as any)._ro = ro;

    wrap.addEventListener("mousedown", (e) => {
      e.preventDefault();
      const target = e.target as HTMLElement;
      if (target.closest(".cm-col-resize, .cm-table-tools")) return;
      const base = view.posAtDOM(wrap) + prefix;
      let pos = base;
      const cell = target.closest("td,th") as HTMLTableCellElement | null;
      if (cell) {
        const r = (cell.parentElement as HTMLTableRowElement).rowIndex;
        const lineIdx = r === 0 ? 0 : r + 1;
        const before = lines.slice(0, lineIdx).reduce((n, l) => n + l.length + 1, 0);
        pos = base + before + cellOffset(lines[lineIdx] ?? "", cell.cellIndex);
      }
      view.dispatch({ selection: { anchor: pos }, scrollIntoView: true });
      view.focus();
    });
    return wrap;
  }

  ignoreEvent() { return true; }
}

const tableTheme = EditorView.baseTheme({
  ".cm-table-wrap": { position: "relative", userSelect: "none", WebkitUserSelect: "none", boxSizing: "border-box", maxWidth: "100%", minWidth: "0" },
  ".cm-table th": { position: "relative" },
  ".cm-table td, .cm-table th": { overflowWrap: "anywhere" },
  ".cm-col-resize": { position: "absolute", top: "0", right: "-3px", width: "7px", height: "100%", cursor: "col-resize", zIndex: "1" },
  ".cm-table th:last-child .cm-col-resize": { right: "0" },
  ".cm-col-resize:hover, .cm-col-resize.active": { background: "rgba(0, 120, 212, .7)" },
  ".cm-table-tools": { display: "flex", gap: "4px", position: "sticky", left: "0", width: "max-content", height: "24px", alignItems: "center", opacity: "0", transition: "opacity .12s" },
  ".cm-table-wrap:hover .cm-table-tools": { opacity: "1" },
  ".cm-table-tools button": { background: "#26292d", color: "#cccccc", border: "1px solid #3a3a3a", borderRadius: "5px", padding: "1px 8px", fontSize: "11px", cursor: "pointer" },
  ".cm-table-tools button:hover": { background: "#33373c", color: "#ffffff" },
  ".cm-table-probe": { position: "absolute", left: "0", top: "0", visibility: "hidden", whiteSpace: "nowrap", width: "max-content", pointerEvents: "none" },
});

function build(state: EditorState): DecorationSet {
  const out: Range<Decoration>[] = [];
  const tree = ensureSyntaxTree(state, state.doc.length, 100) ?? syntaxTree(state);
  tree.iterate({
    enter(node) {
      if (node.name !== "Table") return;
      const tableLine = state.doc.lineAt(node.from);
      if (tableLine.from !== node.from) return false;
      let from = node.from;
      if (tableLine.number > 1) {
        const prev = state.doc.line(tableLine.number - 1);
        if (COLS_RE.test(prev.text)) from = prev.from;
      }
      const touched = state.selection.ranges.some((r) => r.from <= node.to && r.to >= from);
      if (!touched) {
        out.push(
          Decoration.replace({ widget: new TableWidget(state.sliceDoc(from, node.to)), block: true }).range(from, node.to)
        );
      }
      return false;
    },
  });
  return Decoration.set(out, true);
}

export const tables = StateField.define<DecorationSet>({
  create: build,
  update(value, tr) {
    if (tr.docChanged || tr.selection || syntaxTree(tr.state) !== syntaxTree(tr.startState)) return build(tr.state);
    return value;
  },
  provide: (f) => [EditorView.decorations.from(f), tableTheme],
});

export function tableTab(view: EditorView): boolean {
  const { state } = view;
  const pos = state.selection.main.head;
  const line = state.doc.lineAt(pos);
  if (!/^\s*\|/.test(line.text)) return false;

  const idx = line.text.indexOf("|", pos - line.from);
  const atRowEnd = idx < 0 || line.text.slice(idx + 1).trim() === "";
  if (!atRowEnd) {
    const target = line.from + idx + 1 + (line.text[idx + 1] === " " ? 1 : 0);
    view.dispatch({ selection: { anchor: target }, scrollIntoView: true });
    return true;
  }

  let n = line.number + 1;
  while (n <= state.doc.lines) {
    const next = state.doc.line(n);
    if (!/^\s*\|/.test(next.text)) break;
    if (/^\s*\|[\s:|]*-[\s:|-]*\|\s*$/.test(next.text)) { n++; continue; }
    const first = next.text.indexOf("|");
    view.dispatch({
      selection: { anchor: next.from + first + 1 + (next.text[first + 1] === " " ? 1 : 0) },
      scrollIntoView: true,
    });
    return true;
  }

  const cols = (line.text.match(/\|/g)?.length ?? 2) - 1;
  const endLine = state.doc.line(n - 1);
  view.dispatch({
    changes: { from: endLine.to, insert: "\n|" + "    |".repeat(cols) },
    selection: { anchor: endLine.to + 3 },
    scrollIntoView: true,
  });
  return true;
}