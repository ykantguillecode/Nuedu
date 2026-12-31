// Esquema de una nota: interpretar el Markdown y colocar los nodos. Lo usan la vista y el SVG.
import { splitFm } from "./frontmatter";
import { t } from "./i18n.svelte";

export type Detalle = 1 | 2 | 3;
export type MNode = {
  key: string; text: string; level: number; pos: number; children: MNode[]; branch: number;
  /** Punto, párrafo, fórmula…: no es un título. */
  detail?: boolean;
  /** El texto puede ocupar hasta 3 líneas. */
  wrap?: boolean;
};
export type Laid = {
  n: MNode; depth: number; x: number; y: number; w: number; h: number; lines: string[];
  parent: Laid | null; kids: Laid[]; collapsed: boolean; sub: number;
};
export type Laidout = { items: Laid[]; minX: number; maxX: number; minY: number; maxY: number };
export type Measure = (s: string, root: boolean) => number;

export const NODE_H = 34, ROOT_H = 46, LINE_H = 17;
const GAP_X = 64, GAP_Y = 12, MAX_W = 260, MAX_ROOT_W = 340;
const MAX_ITEMS = 8, MAX_LINES = 3;
const HEADING = /^(#{1,6})[ \t]+(.+?)[ \t]*#*[ \t]*$/;
const ITEM = /^([ \t]*)(?:[-*+]|\d{1,9}[.)])[ \t]+(?:\[[ xX]\][ \t]+)?(.*)$/;
const TERM = /^(\*\*[^*]+?:\*\*|\*\*[^*]+\*\*[ \t]*:)[ \t]*(.*)$/;
const IMAGE = /!\[([^\]]*)\]\([^)]*\)/g;

const clean = (s: string) =>
  s.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/\*\*|__|~~|`|\*/g, "").trim();
const plain = (s: string) => clean(s.replace(IMAGE, ""));
const sentence = (s: string) => /^.*?[.!?](?=\s|$)/.exec(s)?.[0] ?? s;

export function parseOutline(md: string, fallback: string, detalle: Detalle = 1): MNode {
  const start = splitFm(md).bodyStart;
  const lines = md.slice(start).split("\n").map((l) => l.replace(/\r$/, ""));
  // Posiciones en el texto original: el `\r` cuenta.
  const offs: number[] = [];
  let off = start;
  for (const l of md.slice(start).split("\n")) { offs.push(off); off += l.length + 1; }

  const wrap = detalle > 1;
  const root: MNode = { key: "root", text: fallback, level: 0, pos: start, children: [], branch: 0, wrap };
  const stack: MNode[] = [root];
  const headings = new Map<MNode, number>(); // hijos que son títulos: sus claves no cambian con el detalle
  const details = new Map<MNode, number>();
  let list: { indent: number; node: MNode }[] = [];
  let para: { text: string; pos: number } | null = null;
  let fence = false;
  let math: { text: string[]; pos: number } | null = null;
  let first = true;

  const add = (parent: MNode, text: string, pos: number): MNode => {
    const i = details.get(parent) ?? 0;
    details.set(parent, i + 1);
    const node: MNode = {
      key: `${parent.key}/d${i}:${text}`, text, level: 7, pos, children: [], branch: parent.branch, detail: true, wrap,
    };
    parent.children.push(node);
    return node;
  };
  const flush = () => {
    if (para) {
      const term = TERM.exec(para.text);
      const text = plain(term ? `${term[1]} ${sentence(term[2])}` : sentence(para.text));
      if (text && (detalle === 3 || (term && detalle === 2))) add(stack[stack.length - 1], text, para.pos);
    }
    para = null;
  };
  const formula = (text: string, pos: number) => {
    if (detalle === 3 && text.trim()) add(stack[stack.length - 1], text.trim(), pos);
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i], pos = offs[i];
    if (/^\s*(```|~~~)/.test(line)) { flush(); fence = !fence; continue; }
    if (fence) continue;
    if (math) {
      const end = line.indexOf("$$");
      math.text.push(end < 0 ? line.trim() : line.slice(0, end).trim());
      if (end >= 0) { formula(math.text.filter(Boolean).join(" "), math.pos); math = null; }
      continue;
    }
    const h = HEADING.exec(line);
    if (h) {
      flush();
      list = [];
      const level = h[1].length;
      const text = clean(h[2]);
      if (first && level === 1) {
        root.text = text || fallback;
        root.pos = pos;
        first = false;
        continue;
      }
      first = false;
      while (stack.length > 1 && stack[stack.length - 1].level >= level) stack.pop();
      const parent = stack[stack.length - 1];
      const n = headings.get(parent) ?? 0;
      headings.set(parent, n + 1);
      const node: MNode = {
        key: `${parent.key}/${n}:${text}`,
        text: text || t("(sin título)"),
        level,
        pos,
        children: [],
        branch: parent === root ? n : parent.branch,
        wrap,
      };
      parent.children.push(node);
      stack.push(node);
      continue;
    }
    if (detalle === 1) continue;

    const body = line.replace(/^\s*(>\s?)+/, "").trim();
    const item = ITEM.exec(line.replace(/^\s*(>\s?)+/, ""));
    if (item && !/^([-*_][ \t]*){3,}$/.test(body)) {
      flush();
      const indent = item[1].replace(/\t/g, "    ").length;
      while (list.length && list[list.length - 1].indent >= indent) list.pop();
      const text = plain(item[2]);
      if (!text || (list.length && detalle === 2)) continue;
      const node = add(list.length ? list[list.length - 1].node : stack[stack.length - 1], text, pos);
      list.push({ indent, node });
      continue;
    }
    if (!body) { flush(); continue; }
    // Continuación sangrada de un punto de lista.
    if (list.length && /^\s/.test(line)) continue;
    list = [];
    if (body.startsWith("$$")) {
      flush();
      const rest = body.slice(2);
      const end = rest.indexOf("$$");
      if (end >= 0) formula(rest.slice(0, end), pos);
      else math = { text: [rest.trim()], pos };
      continue;
    }
    if (body.startsWith("|")) {
      flush();
      if (detalle === 3 && /^\|?[ \t:|-]*-[ \t:|-]*$/.test(lines[i + 1]?.trim() ?? "")) {
        const cells = body.replace(/^\||\|$/g, "").split("|").map(plain).filter(Boolean);
        if (cells.length) add(stack[stack.length - 1], cells.join(" · "), pos);
      }
      while (lines[i + 1]?.trim().startsWith("|")) i++;
      continue;
    }
    if (detalle === 3) {
      for (const m of body.matchAll(IMAGE)) if (m[1].trim()) add(stack[stack.length - 1], m[1].trim(), pos);
    }
    if (/^([-*_=][ \t]*){3,}$|^<!--/.test(body)) { flush(); continue; }
    if (TERM.test(body)) flush();
    if (para) para.text += " " + body;
    else para = { text: body, pos };
  }
  flush();

  if (detalle === 2) {
    const cap = (n: MNode) => {
      const points = n.children.filter((c) => c.detail);
      if (points.length > MAX_ITEMS) {
        const extra = points.slice(MAX_ITEMS);
        const more: MNode = {
          key: `${n.key}/+`, text: `+${extra.length}`, level: 7, pos: extra[0].pos,
          children: [], branch: n.branch, detail: true,
        };
        n.children.splice(n.children.indexOf(extra[0]), extra.length, more);
      }
      n.children.forEach(cap);
    };
    cap(root);
  }
  return root;
}

// ---------- Medir y colocar ----------
/** Recorta a lo ancho; `force` añade "…" aunque quepa (queda texto fuera). */
function fitLine(s: string, max: number, root: boolean, measure: Measure, force = false) {
  if (!force && measure(s, root) <= max) return s;
  const c = [...s];
  while (c.length && measure(c.join("") + "…", root) > max) c.pop();
  return c.join("").trimEnd() + "…";
}

function lineas(n: MNode, root: boolean, measure: Measure): string[] {
  const max = root ? MAX_ROOT_W - 36 : MAX_W - 28;
  if (!n.wrap) return [fitLine(n.text, max, root, measure)];
  const words = n.text.split(/\s+/).filter(Boolean);
  const out: string[] = [];
  while (words.length && out.length < MAX_LINES) {
    let line = words.shift()!;
    while (words.length && measure(`${line} ${words[0]}`, root) <= max) line += " " + words.shift();
    out.push(fitLine(line, max, root, measure, out.length === MAX_LINES - 1 && words.length > 0));
  }
  return out;
}

export function layout(root: MNode, hidden: Set<string>, measure: Measure): Laidout {
  const all: Laid[] = [];
  const colW: number[] = [];
  const build = (n: MNode, depth: number, parent: Laid | null): Laid => {
    const isRoot = depth === 0;
    const lines = lineas(n, isRoot, measure);
    // Sin partir, el ancho sale del texto entero: uno recortado ocupa el máximo.
    const text = Math.ceil(Math.max(0, ...(n.wrap ? lines : [n.text]).map((s) => measure(s, isRoot))));
    const w = isRoot
      ? Math.min(MAX_ROOT_W, Math.max(120, text + 36))
      : Math.min(MAX_W, Math.max(72, text + 28));
    const h = Math.max(isRoot ? ROOT_H : NODE_H, lines.length * LINE_H + 14);
    const l: Laid = {
      n, depth, x: 0, y: 0, w, h, lines, parent, kids: [], collapsed: hidden.has(n.key), sub: 0,
    };
    colW[depth] = Math.max(colW[depth] ?? 0, l.w);
    all.push(l);
    if (!l.collapsed) l.kids = n.children.map((c) => build(c, depth + 1, l));
    return l;
  };
  const top = build(root, 0, null);
  const xs: number[] = [0];
  for (let d = 1; d < colW.length; d++) xs[d] = xs[d - 1] + colW[d - 1] + GAP_X;

  const size = (l: Laid): number => {
    const s = l.kids.reduce((a, c) => a + size(c), 0);
    l.sub = Math.max(s, l.h + GAP_Y);
    return l.sub;
  };
  const place = (l: Laid, y0: number) => {
    l.x = xs[l.depth];
    if (!l.kids.length) { l.y = y0 + (l.sub - l.h) / 2; return; }
    const s = l.kids.reduce((a, c) => a + c.sub, 0);
    let y = y0 + (l.sub - s) / 2;
    for (const c of l.kids) { place(c, y); y += c.sub; }
    const a = l.kids[0], z = l.kids[l.kids.length - 1];
    // Sin salirse de su franja: un padre de 3 líneas pisaría a sus hermanos.
    l.y = Math.min(y0 + l.sub - l.h, Math.max(y0, (a.y + a.h / 2 + z.y + z.h / 2) / 2 - l.h / 2));
  };
  size(top);
  place(top, 0);

  const minY = Math.min(...all.map((l) => l.y));
  const maxY = Math.max(...all.map((l) => l.y + l.h));
  const maxX = Math.max(...all.map((l) => l.x + l.w + (l.n.children.length ? 24 : 0)));
  return { items: all, minX: 0, maxX, minY, maxY };
}

export function edge(l: Laid) {
  const p = l.parent!;
  const x1 = p.x + p.w + 20, y1 = p.y + p.h / 2;
  const x2 = l.x, y2 = l.y + l.h / 2;
  const dx = (x2 - x1) * 0.5;
  return `M${x1} ${y1} C${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
}

export const descendants = (n: MNode): number => n.children.reduce((a, c) => a + 1 + descendants(c), 0);

/** Ramas que quedan contraídas para ver `max` niveles bajo la raíz (0 = todos). */
export function foldTo(root: MNode, max: number): Set<string> {
  const s = new Set<string>();
  const walk = (n: MNode, depth: number) => {
    if (max && depth >= max && n.children.length) s.add(n.key);
    n.children.forEach((c) => walk(c, depth + 1));
  };
  walk(root, 0);
  return s;
}

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Nodos cuyo texto contiene `q` (sin mayúsculas ni acentos), con sus antecesores. */
export function findNodes(root: MNode, q: string) {
  const out: { key: string; up: string[] }[] = [];
  const needle = fold(q.trim());
  const walk = (n: MNode, up: string[]) => {
    if (needle && fold(n.text).includes(needle)) out.push({ key: n.key, up });
    for (const c of n.children) walk(c, [...up, n.key]);
  };
  walk(root, []);
  return out;
}

// ---------- Preferencias (de la app, como el tema) ----------
export type Prefs = { detalle: Detalle; niveles: number };

export function loadPrefs(): Prefs {
  try {
    const v = JSON.parse(localStorage.getItem("nuedu.esquema") ?? "{}");
    return {
      detalle: v.detalle === 2 || v.detalle === 3 ? v.detalle : 1,
      niveles: Number.isInteger(v.niveles) && v.niveles >= 0 && v.niveles <= 6 ? v.niveles : 0,
    };
  } catch {
    return { detalle: 1, niveles: 0 };
  }
}

export function savePrefs(p: Prefs) {
  try { localStorage.setItem("nuedu.esquema", JSON.stringify(p)); } catch { /* sin almacenamiento */ }
}

/** Ramas contraídas por ruta de nota, mientras dure la app. */
export const plegado = new Map<string, Set<string>>();

let ctx: CanvasRenderingContext2D | null = null;
export const medir: Measure = (s, root) => {
  ctx ??= document.createElement("canvas").getContext("2d");
  if (!ctx) return s.length * 7.5;
  ctx.font = root
    ? "600 15px 'Inter Variable', system-ui, sans-serif"
    : "13px 'Inter Variable', system-ui, sans-serif";
  return ctx.measureText(s).width;
};
