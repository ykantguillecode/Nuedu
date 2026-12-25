import { EditorView, WidgetType } from "@codemirror/view";
import { Facet } from "@codemirror/state";
import katex from "katex";

/** Lo que los widgets necesitan de la app; lo aporta Editor.svelte. */
export type EditorEnv = {
  path: () => string;                 // ruta de la nota
  image: (src: string) => string;     // src de Markdown -> URL mostrable
  open: (url: string) => void;        // enlace web o nota relativa
};
export const editorEnv = Facet.define<EditorEnv, EditorEnv>({
  combine: (v) => v[0] ?? { path: () => "", image: (src) => src, open: () => {} },
});

export const COLS_RE = /^<!--\s*cols:\s*([\d,\s]+?)\s*-->\s*$/;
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

// Dentro de una celda "|" va como "\\|" (también el ancho de imagen: ![alt\\|300](ruta))
const rowText = (cells: string[]) => "| " + cells.map((c) => c.replace(/\|/g, "\\|")).join(" | ") + " |";

const INLINE_RE = /(!\[[^\]]*\]\([^)]+\)|\[[^\]]+\]\([^)]+\)|`[^`]+`|(?<!\\)\$(?![\s$])[^$]*?[^\s\\$]\$|\*\*[^*]+\*\*|~~[^~]+~~|\*[^*]+\*)/;

function inline(parent: HTMLElement, text: string, env: EditorEnv) {
  text.split(INLINE_RE).forEach((part, i) => {
    if (!part) return;
    if (i % 2 === 0) { parent.append(part.replace(/\\\$/g, "$")); return; }
    const link = /^(!?)\[([^\]]*)\]\(<?([^)>]+)>?\)$/.exec(part);
    let el: HTMLElement;
    if (link?.[1]) {
      const img = document.createElement("img");
      const size = /^(.*)\|(\d+)$/.exec(link[2]);
      img.alt = size ? size[1] : link[2];
      if (size) img.width = Number(size[2]);
      img.src = env.image(link[3]);
      el = img;
    } else if (link) {
      el = document.createElement("a");
      el.className = "cm-link";
      el.title = "Ctrl+clic para abrir";
      el.dataset.url = link[3];
      inline(el, link[2], env);
    } else if (part[0] === "$") {
      el = document.createElement("span");
      katex.render(part.slice(1, -1), el, { throwOnError: false, trust: false });
    } else if (part[0] === "`") {
      el = document.createElement("code");
      el.textContent = part.slice(1, -1);
    } else {
      const n = part.startsWith("**") || part.startsWith("~~") ? 2 : 1;
      el = document.createElement(part[0] === "~" ? "del" : n === 2 ? "strong" : "em");
      inline(el, part.slice(n, -n), env);
    }
    parent.append(el);
  });
}

export type TableOp = "row" | "col" | "delRow" | "delCol" | "left" | "center" | "right";
const ALIGN = { left: ":---", center: ":---:", right: "---:" };

/**
 * Edita una tabla. `lines` = [cabecera, separador, ...filas]; `row` 0 es la cabecera.
 * Con `value` escribe primero la celda (row, col). Sin `op` solo cambia esa línea.
 */
export function editTable(lines: string[], row: number, col: number, op: TableOp | null, value?: string): string[] {
  const out = [...lines];
  const at = row === 0 ? 0 : row + 1;
  if (value !== undefined && out[at] !== undefined) {
    const cells = splitRow(out[at]);
    while (cells.length <= col) cells.push("");
    const next = value.trim().replace(/\\\|/g, "|"); // "\|" tecleado = "|"; rowText lo vuelve a escapar
    if (cells[col] !== next) {
      cells[col] = next;
      out[at] = rowText(cells);
    }
  }
  if (!op) return out;
  const [head, sep, ...rows] = out.map(splitRow);
  const all = [head, sep, ...rows];
  if (op === "col") { head.push(""); sep.push("---"); rows.forEach((r) => r.push("")); }
  all.forEach((r) => { while (r.length < head.length) r.push(r === sep ? "---" : ""); });
  if (op === "row") all.push(head.map(() => ""));
  else if (op === "delRow") { if (row > 0) all.splice(row + 1, 1); }
  else if (op === "delCol") { if (head.length > 1) all.forEach((r) => r.splice(col, 1)); }
  else if (op !== "col") sep[col] = sep[col] === ALIGN[op] ? "---" : ALIGN[op];
  return all.map(rowText);
}

const ICONS = {
  fit: "M4 5v14M20 5v14M8 12h8M10 9l-3 3 3 3M14 9l3 3-3 3",
  equal: "M4 5h16v14H4zM9.3 5v14M14.7 5v14",
  reset: "M5 9a8 8 0 1 1-1 4M4 4v5h5",
  row: "M4 4h16v7H4zM12 14v7M8.5 17.5h7",
  col: "M4 4h7v16H4zM17.5 8.5v7M14 12h7",
  delRow: "M4 4h16v7H4zM9 15l6 6M15 15l-6 6",
  delCol: "M4 4h7v16H4zM15 9l6 6M21 9l-6 6",
  left: "M4 6h16M4 10h10M4 14h16M4 18h10",
  center: "M4 6h16M7 10h10M4 14h16M7 18h10",
  right: "M4 6h16M10 10h10M4 14h16M10 18h10",
};

// Celda que debe seguir activa cuando CodeMirror recree el widget tras un cambio
let resume: { view: EditorView; src: string; r: number; c: number; edit: boolean } | null = null;

function cellOffset(line: string, col: number): number {
  const pipes: number[] = [];
  for (let i = 0; i < line.length; i++) if (line[i] === "|" && line[i - 1] !== "\\") pipes.push(i);
  const leading = line.trimStart().startsWith("|");
  const start = leading ? (pipes[col] ?? line.length - 1) + 1 : col === 0 ? 0 : (pipes[col - 1] ?? line.length - 1) + 1;
  return Math.min(start + (line[start] === " " ? 1 : 0), line.length);
}

export class TableWidget extends WidgetType {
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
    const env = view.state.facet(editorEnv);
    const src = this.src;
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

    let cur: { r: number; c: number } | null = null;
    let input: HTMLInputElement | null = null;
    const current = () => (input && cur ? editTable(lines, cur.r, cur.c, null, input.value) : lines);

    // `next` undefined conserva el comentario de anchos tal cual; null lo quita
    function commit(next: number[] | null | undefined, newLines: string[] = current(), target = cur, edit = !!input) {
      if (!wrap.isConnected) return;
      const base = view.posAtDOM(wrap);
      const final = next ? shrink(next, avail()) : null;
      const head = next === undefined ? src.slice(0, prefix) : final ? `<!-- cols: ${final.join(",")} -->\n` : "";
      const text = head + newLines.join("\n");
      if (text === src) return;
      input = null; // el blur del widget que desaparece no debe volver a guardar
      resume = target ? { view, src: text, ...target, edit } : null;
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

    const cellText = (r: number, c: number) => splitRow(lines[r === 0 ? 0 : r + 1] ?? "")[c] ?? "";

    function fill(cell: HTMLTableCellElement, text: string) {
      const handle = cell.querySelector(":scope > .cm-col-resize");
      cell.replaceChildren();
      inline(cell, text, env);
      if (handle) cell.append(handle);
    }

    headers.forEach((h, i) => {
      const th = document.createElement("th");
      if (aligns[i]) th.style.textAlign = aligns[i];
      const handle = document.createElement("div");
      handle.className = "cm-col-resize";
      handle.title = "Arrastra para cambiar el ancho · doble clic para autoajustar";
      attachResize(handle, i);
      th.append(handle);
      fill(th, h);
      headRow.append(th);
    });
    const body = table.createTBody();
    for (const l of lines.slice(2)) {
      const tr = body.insertRow();
      const cells = splitRow(l);
      for (let i = 0; i < Math.max(ncols, cells.length); i++) {
        const td = tr.insertCell();
        if (aligns[i]) td.style.textAlign = aligns[i];
        inline(td, cells[i] ?? "", env);
      }
    }
    table.prepend(colgroup);

    const tools = document.createElement("div");
    tools.className = "cm-table-tools";
    const needCell: [HTMLButtonElement, () => boolean][] = [];
    const sync = () => needCell.forEach(([b, ok]) => (b.disabled = !cur || !ok()));
    const tool = (icon: keyof typeof ICONS, title: string, fn: () => void, enabled?: () => boolean) => {
      const b = document.createElement("button");
      b.type = "button";
      b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[icon]}"/></svg>`;
      b.title = title;
      b.setAttribute("aria-label", title);
      b.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); fn(); });
      tools.append(b);
      if (enabled) needCell.push([b, enabled]);
    };

    /** Guarda la celda en edición, aplica `op` sobre la celda activa y sigue en `next`. */
    function run(op: TableOp | null, next?: { r: number; c: number }, nextW?: number[] | null) {
      const at = cur ?? { r: 0, c: 0 };
      const newLines = editTable(lines, at.r, at.c, op, input?.value);
      if (op || newLines.join("\n") !== lines.join("\n")) {
        const r = Math.min(at.r, newLines.length - 2), c = Math.min(at.c, splitRow(newLines[0]).length - 1);
        commit(nextW, newLines, next ?? (cur && { r, c }), next ? true : !!input);
        return;
      }
      close();
      if (next) start(next.r, next.c);
    }

    // Cierra la edición sin guardar
    function close() {
      if (!input || !cur) return;
      const cell = input.parentElement as HTMLTableCellElement;
      input = null;
      fill(cell, cellText(cur.r, cur.c));
    }

    function start(r: number, c: number) {
      const cell = table.rows[r]?.cells[c];
      if (!cell) return;
      cur = { r, c };
      sync();
      const el = document.createElement("input");
      el.className = "cm-cell-input";
      el.size = 1;
      el.value = cellText(r, c);
      el.setAttribute("aria-label", `Celda, fila ${r + 1}, columna ${c + 1}`);
      const handle = cell.querySelector(":scope > .cm-col-resize");
      cell.replaceChildren(el, ...(handle ? [handle] : []));
      input = el;
      el.focus();
      // En microtarea: el blur puede saltar en mitad de una actualización de CodeMirror
      el.addEventListener("blur", () => queueMicrotask(() => { if (input === el && wrap.isConnected) run(null); }));
      el.addEventListener("keydown", (e) => {
        if (e.isComposing) return;
        const last = lines.length - 2;
        if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); view.focus(); }
        else if (e.key === "Enter") {
          e.preventDefault();
          const next = r < last ? { r: r + 1, c } : undefined;
          run(null, next);
          if (!next) view.focus();
        } else if (e.key === "Tab") {
          e.preventDefault();
          let i = r * ncols + c + (e.shiftKey ? -1 : 1);
          if (i < 0) return;
          const next = { r: Math.floor(i / ncols), c: i % ncols };
          run(next.r > last ? "row" : null, next);
        } else if ((e.ctrlKey || e.metaKey) && e.key.length > 0 && !/^([acvxyz]|Control|Meta|Shift|Backspace|Delete|Arrow.*|Home|End)$/i.test(e.key)) {
          run(null); // atajos de la app (Ctrl+S, Ctrl+W...): guardar la celda antes de que actúen
        }
      });
    }

    tool("fit", "Ajustar cada columna a su contenido", () => {
      ensureFixed();
      widths = shrink(headers.map((_, i) => fit(i)), avail());
      apply();
      commit(widths);
    });
    tool("equal", "Repartir el ancho por igual", () => {
      const each = Math.max(MIN_W, Math.floor(avail() / ncols));
      widths = headers.map(() => each);
      apply();
      commit(widths);
    });
    tool("reset", "Quitar los anchos fijos", () => commit(null));
    tool("row", "Añadir fila al final", () => run("row"));
    tool("col", "Añadir columna al final", () => run("col", undefined, widths ? [...widths, DEF_W] : null));
    tool("delRow", "Borrar la fila de la celda activa", () => run("delRow"), () => cur!.r > 0);
    tool("delCol", "Borrar la columna de la celda activa",
      () => run("delCol", undefined, widths?.filter((_, i) => i !== cur!.c) ?? null), () => ncols > 1);
    tool("left", "Alinear columna a la izquierda", () => run("left"), () => true);
    tool("center", "Centrar columna", () => run("center"), () => true);
    tool("right", "Alinear columna a la derecha", () => run("right"), () => true);
    sync();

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
      const target = e.target as HTMLElement;
      if (target.closest("input")) return;
      e.preventDefault(); // el foco sigue en la celda en edición
      if (target.closest(".cm-col-resize, .cm-table-tools")) return;
      const url = target.closest<HTMLElement>("a[data-url]")?.dataset.url;
      if (url && (e.ctrlKey || e.metaKey)) { env.open(url); return; }
      const cell = target.closest("td,th") as HTMLTableCellElement | null;
      if (cell) {
        const r = (cell.parentElement as HTMLTableRowElement).rowIndex;
        run(null, { r, c: cell.cellIndex });
        return;
      }
      // Fuera de las celdas: cursor en la tabla, que muestra el Markdown
      view.dispatch({ selection: { anchor: view.posAtDOM(wrap) + prefix }, scrollIntoView: true });
      view.focus();
    });

    if (resume && resume.view === view && resume.src === src) {
      const { r, c, edit } = resume;
      resume = null;
      cur = { r, c };
      sync();
      if (edit) queueMicrotask(() => { if (wrap.isConnected) start(r, c); });
    }
    return wrap;
  }

  ignoreEvent() { return true; }
}

export const tableTheme = EditorView.baseTheme({
  ".cm-table-raw": { fontFamily: "ui-monospace, monospace", fontSize: "13px" },
  ".cm-table": { borderCollapse: "collapse", minWidth: "50%" },
  ".cm-table th, .cm-table td": { border: "1px solid #3a3a3a", padding: "6px 12px", height: "1.7em" },
  ".cm-table th": { position: "relative", background: "#26292d", fontWeight: "600" },
  ".cm-table code": { background: "#2a2a2a", padding: "0 4px", borderRadius: "4px" },
  ".cm-table img": { maxWidth: "100%" },
  ".cm-cell-input": { width: "100%", background: "transparent", color: "inherit", border: "0", padding: "0", font: "inherit", textAlign: "inherit", outline: "1px solid #0078d4" },
  ".cm-table-wrap": { overflowX: "auto", cursor: "text", position: "relative", userSelect: "none", WebkitUserSelect: "none", boxSizing: "border-box", maxWidth: "100%", minWidth: "0" },
  ".cm-table td, .cm-table th": { overflowWrap: "anywhere" },
  ".cm-col-resize": { position: "absolute", top: "0", right: "-3px", width: "7px", height: "100%", cursor: "col-resize", zIndex: "1" },
  ".cm-table th:last-child .cm-col-resize": { right: "0" },
  ".cm-col-resize:hover, .cm-col-resize.active": { background: "rgba(0, 120, 212, .7)" },
  ".cm-table-tools": { display: "flex", gap: "4px", position: "sticky", left: "0", width: "max-content", height: "24px", alignItems: "center", opacity: "0", transition: "opacity .12s" },
  ".cm-table-wrap:hover .cm-table-tools, .cm-table-wrap:focus-within .cm-table-tools": { opacity: "1" },
  ".cm-table-tools button": { background: "#26292d", color: "#cccccc", border: "1px solid #3a3a3a", borderRadius: "5px", padding: "2px 6px", cursor: "pointer", display: "flex" },
  ".cm-table-tools button:disabled": { opacity: ".35", cursor: "default" },
  ".cm-table-tools svg": { width: "14px", height: "14px", fill: "none", stroke: "currentColor", strokeWidth: "1.8", strokeLinecap: "round", strokeLinejoin: "round" },
  ".cm-table-tools button:hover": { background: "#33373c", color: "#ffffff" },
  ".cm-table-probe": { position: "absolute", left: "0", top: "0", visibility: "hidden", whiteSpace: "nowrap", width: "max-content", pointerEvents: "none" },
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