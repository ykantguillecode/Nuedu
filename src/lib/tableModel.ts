// Modelo de las tablas Markdown, sin DOM.
export const COLS_RE = /^<!--\s*cols:\s*([\d,\s]+?)\s*-->\s*$/;
export const MIN_W = 48;
export const MAX_W = 520;
export const DEF_W = 140;
export const CELL_PAD = 28;

export const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);

export function shrink(w: number[], avail: number): number[] {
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

export function parseCols(line: string): number[] | null {
  const m = COLS_RE.exec(line);
  if (!m) return null;
  const w = m[1].split(",").map((x) => parseInt(x, 10)).filter((n) => n > 0);
  return w.length ? w : null;
}

export function splitRow(line: string): string[] {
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
