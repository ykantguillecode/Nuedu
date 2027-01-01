// Tokens de marked -> nodos de pdfmake.
import { Marked } from "marked";
import { chartSvg } from "./chart";
import { embedKind, srcName } from "./fileKinds";
import { parseAlt } from "./exportHtml";
import { mathMarked, type MathImage } from "./mathPng";
import { t as tr } from "./i18n.svelte";

// A4 en puntos (595.28 x 841.89), márgenes de unos 2 cm
export const MARGIN_X = 57;
export const MARGIN_TOP = 78;
export const MARGIN_BOTTOM = 62;
export const CONTENT_W = 595.28 - MARGIN_X * 2;

const COLS_RE = /^<!--\s*cols:\s*([\d,\s]+?)\s*-->$/;
const EMOJI = /[\p{Extended_Pictographic}\p{Emoji_Modifier}\uFE0F\u200D\u20E3]/gu;
// ---------- texto ----------
type St = { bold?: boolean; italics?: boolean; decoration?: string; color?: string; background?: string; link?: string; fontSize?: number };
export type Img = { image: string; width: number; height: number };

export const md = new Marked(mathMarked);

// pdfmake no admite imágenes dentro de una línea: se reserva el hueco con dos NBSP enlazados a
// "nuedu-math:N" y drawMath() pinta el PNG encima con pdf-lib y borra el enlace.
const NBSP_EM = 0.28125; // avance del NBSP en Inter Regular
export const ASCENDER_EM = 0.96875;
export type Slot = MathImage & { size: number };

function mathRun(m: MathImage, textSize: number, slots: Slot[]) {
  const k = Math.min(textSize / 11, CONTENT_W / m.width);
  const s = { url: m.url, width: m.width * k, ascent: m.ascent * k, depth: m.depth * k };
  // Las fórmulas altas agrandan el hueco para que la línea no se monte sobre las vecinas
  const size = Math.max(textSize, s.ascent / 1.15, s.depth / 0.55);
  slots.push({ ...s, size });
  return {
    text: "\u00a0\u00a0",
    fontSize: size,
    characterSpacing: s.width - 2 * NBSP_EM * size,
    link: `nuedu-math:${slots.length - 1}`,
    bold: false,
    italics: false,
    preserveLeadingSpaces: true,
    preserveTrailingSpaces: true,
  };
}

const strip = (s: string) => s.replace(EMOJI, "");
const unesc = (s: string) =>
  s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
export const clean = (s: string) => strip(unesc(s));
const run = (text: string, st: St) => ({ text: clean(text), ...st });

type Ctx = { cols: number[] | null; slots: Slot[] };

function inlineRuns(tokens: any[] | undefined, slots: Slot[], st: St = {}): any[] {
  const out: any[] = [];
  for (const t of tokens ?? []) {
    switch (t.type) {
      case "strong": out.push(...inlineRuns(t.tokens, slots, { ...st, bold: true })); break;
      case "em": out.push(...inlineRuns(t.tokens, slots, { ...st, italics: true })); break;
      case "del": out.push(...inlineRuns(t.tokens, slots, { ...st, decoration: "lineThrough" })); break;
      case "link":
        out.push(...inlineRuns(t.tokens, slots, { ...st, link: t.href, color: "#1a56c4", decoration: "underline" }));
        break;
      case "codespan": out.push(run(t.text, { ...st, background: "#eceff3" })); break;
      case "br": out.push({ text: "\n" }); break;
      case "image":
        if (embedKind(t.href) !== "image") {
          out.push(run(parseAlt(t.text).alt || srcName(t.href), { ...st, link: t.href, color: "#1a56c4", decoration: "underline" }));
          break;
        }
        // Solo llega aquí si no se pudo cargar o va dentro de otro formato (ver flow)
        out.push(run(`[${tr("imagen")}${t.text ? ": " + parseAlt(t.text).alt : ""}]`, { ...st, italics: true, color: "#8b8b8b" }));
        break;
      case "checkbox": break; // la marca la pone la lista
      case "math":
        if (t.png) out.push(mathRun(t.png, st.fontSize ?? 11, slots));
        else out.push(run(t.raw, st));
        break;
      case "html":
        if (/^<br\s*\/?>$/i.test(String(t.raw ?? "").trim())) out.push({ text: "\n" });
        break;
      default:
        if (t.tokens) out.push(...inlineRuns(t.tokens, slots, st));
        else out.push(run(t.text ?? t.raw ?? "", st));
    }
  }
  return out;
}

// Texto con imágenes: se parte el párrafo (o la celda) en trozos apilados
function flow(tokens: any[], slots: Slot[], st: St = {}): any {
  const parts: any[] = [];
  let pending: any[] = [];
  const flush = () => {
    const runs = inlineRuns(pending, slots, st);
    if (runs.some((r) => r.link || r.text.trim())) parts.push({ text: runs });
    pending = [];
  };
  for (const t of tokens) {
    if (t.type === "image" && t.img) { flush(); parts.push({ ...(t.img as Img) }); }
    else pending.push(t);
  }
  if (!parts.length) {
    const runs = inlineRuns(pending, slots, st);
    return { text: runs.length ? runs : " " };
  }
  flush();
  return parts.length === 1 ? parts[0] : { stack: parts };
}

// ---------- bloques ----------
type Item = { node: any; kind: "heading" | "block" | "table"; level?: number; size: number };

const H_SIZE: Record<number, number> = { 1: 20, 2: 16, 3: 13.5, 4: 12, 5: 11, 6: 11 };
const H_TOP: Record<number, number> = { 1: 6, 2: 14, 3: 12, 4: 10, 5: 8, 6: 8 };

const tableLayout = {
  hLineWidth: () => 0.6,
  vLineWidth: () => 0.6,
  hLineColor: () => "#d5d9e0",
  vLineColor: () => "#d5d9e0",
  paddingLeft: () => 6,
  paddingRight: () => 6,
  paddingTop: () => 4,
  paddingBottom: () => 4,
};
const quoteLayout = {
  hLineWidth: () => 0,
  vLineWidth: (i: number) => (i === 0 ? 2.5 : 0),
  vLineColor: () => "#c3c9d2",
  paddingLeft: () => 10,
  paddingRight: () => 0,
  paddingTop: () => 0,
  paddingBottom: () => 0,
};
const codeLayout = {
  hLineWidth: () => 0,
  vLineWidth: () => 0,
  paddingLeft: () => 10,
  paddingRight: () => 10,
  paddingTop: (i: number) => (i === 0 ? 8 : 1),
  paddingBottom: (i: number, node: any) => (i === node.table.body.length - 1 ? 8 : 1),
  fillColor: () => "#f3f4f6",
};

function tableNode(t: any, cols: number[] | null, slots: Slot[]) {
  const n = t.header.length;
  // Las imágenes de una celda no pueden pasar del ancho aproximado de su columna
  const fit = (c: any) => {
    for (const x of c.tokens) {
      if (x.img) x.img = scaleTo(x.img, Math.max(24, CONTENT_W / n - 14));
    }
    return c.tokens;
  };
  const head = t.header.map((c: any) => ({
    ...flow(fit(c), slots, { bold: true }),
    fillColor: "#eef1f5",
    alignment: c.align ?? undefined,
  }));
  const rows = t.rows.map((r: any[]) =>
    r.map((c: any) => ({ ...flow(fit(c), slots), alignment: c.align ?? undefined }))
  );
  let weights: number[];
  if (cols && cols.length === n) weights = cols;
  else {
    weights = Array.from({ length: n }, (_, i) => {
      const lens = [t.header[i].text, ...t.rows.map((r: any[]) => r[i]?.text ?? "")].map((s: string) => s.length);
      return Math.min(40, Math.max(6, ...lens));
    });
  }
  const total = weights.reduce((a, b) => a + b, 0);
  // Ancho útil = página - relleno lateral de cada celda (6+6) - líneas verticales
  const avail = CONTENT_W - n * 12 - (n + 1) * 0.6 - 1;
  let widths = weights.map((w) => Math.max(24, (w / total) * avail));
  const sum2 = widths.reduce((a, b) => a + b, 0);
  if (sum2 > avail) widths = widths.map((w) => (w * avail) / sum2);
  return {
    table: { headerRows: 1, dontBreakRows: true, widths, body: [head, ...rows] },
    layout: tableLayout,
    margin: [0, 2, 0, 9],
  };
}

export function blocks(tokens: any[], st: Ctx): Item[] {
  const out: Item[] = [];
  const mk = (kind: Item["kind"], node: any, size: number, level?: number) => out.push({ node, kind, size, level });

  for (const t of tokens) {
    const cols = st.cols;
    if (t.type !== "html" && t.type !== "space") st.cols = null;

    switch (t.type) {
      case "space": break;

      case "html": {
        const m = COLS_RE.exec(String(t.text ?? t.raw).trim());
        if (m) st.cols = m[1].split(",").map((x) => parseInt(x, 10)).filter((x) => x > 0);
        else {
          const txt = clean(String(t.text).replace(/<[^>]+>/g, "")).trim();
          if (txt && !String(t.text).trim().startsWith("<!--")) {
            mk("block", { text: txt, margin: [0, 0, 0, 7] }, txt.length);
          }
        }
        break;
      }

      case "heading": {
        const d = Math.min(6, t.depth);
        mk(
          "heading",
          { text: inlineRuns(t.tokens, st.slots, { bold: true, fontSize: H_SIZE[d] }), fontSize: H_SIZE[d], color: "#111827", margin: [0, H_TOP[d], 0, 5] },
          0,
          d
        );
        break;
      }

      case "paragraph":
      case "text": {
        const toks = t.tokens ?? [{ type: "text", text: t.text }];
        // Una imagen ocupa mucho: el párrafo no cuenta como "corto" para ir pegado al título
        const size = toks.some((x: any) => x.img) ? Infinity : String(t.raw ?? "").length;
        mk("block", { ...flow(toks, st.slots), margin: [0, 0, 0, 7] }, size);
        break;
      }

      case "list": {
        const items = t.items.map((it: any) => {
          const inner = blocks(it.tokens, { cols: null, slots: st.slots }).map((i) => i.node);
          if (it.task) {
            const mark = it.checked ? "[x] " : "[ ] ";
            const f = inner[0];
            if (f && Array.isArray(f.text)) f.text.unshift({ text: mark });
            else inner.unshift({ text: mark });
          }
          return inner.length === 1 ? inner[0] : { stack: inner };
        });
        const node = t.ordered
          ? { ol: items, start: t.start || 1, margin: [0, 0, 0, 7] }
          : { ul: items, margin: [0, 0, 0, 7] };
        mk("block", node, String(t.raw ?? "").length);
        break;
      }

      case "mathBlock": {
        if (!t.png) { mk("block", { text: clean(t.raw).trim(), margin: [0, 0, 0, 7] }, t.raw.length); break; }
        const m: MathImage = t.png;
        const img = scaleTo({ image: m.url, width: m.width, height: m.ascent + m.depth }, CONTENT_W);
        mk("block", { ...img, alignment: "center", margin: [0, 3, 0, 10] }, 0);
        break;
      }

      case "code": {
        if (t.lang === "grafica") {
          try {
            const width = Math.min(CONTENT_W, 450);
            // chartSvg es 600x320
            // pdfmake no carga la fuente del texto SVG y usa la última dibujada: el espacio fija Inter Regular
            const svg = { svg: chartSvg(t.text, false), width, alignment: "center" };
            mk("block", { stack: [{ text: " ", fontSize: 1 }, svg], unbreakable: true, margin: [0, 4, 0, 10] }, 0);
            break;
          } catch (e) {
            mk("block", { text: tr("Gráfica no válida: {error}", { error: (e as Error).message }), italics: true, color: "#8b8b8b", margin: [0, 0, 0, 4] }, 0);
          }
        }
        const lines = String(t.text).split("\n");
        mk(
          "block",
          {
            table: {
              dontBreakRows: true,
              widths: ["*"],
              body: lines.map((l) => [{ text: clean(l) || " ", preserveLeadingSpaces: true, fontSize: 9.5 }]),
            },
            layout: codeLayout,
            margin: [0, 2, 0, 9],
          },
          lines.join("\n").length
        );
        break;
      }

      case "blockquote": {
        const inner = blocks(t.tokens, { cols: null, slots: st.slots }).map((i) => [{ ...i.node, color: "#4b5563" }]);
        mk(
          "block",
          { table: { dontBreakRows: true, widths: ["*"], body: inner.length ? inner : [[{ text: " " }]] }, layout: quoteLayout, margin: [0, 2, 0, 9] },
          String(t.raw ?? "").length
        );
        break;
      }

      case "hr":
        mk(
          "block",
          { canvas: [{ type: "line", x1: 0, y1: 0, x2: CONTENT_W, y2: 0, lineWidth: 0.8, lineColor: "#d0d5dc" }], margin: [0, 8, 0, 10] },
          0
        );
        break;

      case "table":
        mk("table", tableNode(t, cols, st.slots), 0);
        break;

      default:
        break;
    }
  }
  return out;
}

// Un título nunca queda solo al final de una página:
// - si lo que le sigue es corto, título + contenido forman un bloque indivisible
// - si es largo, se marca como título y pageBreakBefore lo mueve a la página siguiente
export function assemble(items: Item[]): any[] {
  const out: any[] = [];
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (it.kind !== "heading") { out.push(it.node); continue; }
    const group: Item[] = [it];
    let j = i + 1;
    while (items[j]?.kind === "heading") group.push(items[j++]);
    const nxt = items[j];
    if (nxt && nxt.kind === "block" && nxt.size <= 700) {
      out.push({ stack: [...group.map((g) => g.node), nxt.node], unbreakable: true });
      i = j;
    } else {
      for (const g of group) { g.node.headlineLevel = g.level; out.push(g.node); }
      i = j - 1;
    }
  }
  return out;
}

export function pageBreakBefore(node: any, a: any, _b?: any, c?: any): boolean {
  if (node.headlineLevel == null) return false;
  const following: any[] = (typeof a?.getFollowingNodesOnPage === "function" ? a.getFollowingNodesOnPage() : a) ?? [];
  const previous: any[] = (typeof a?.getPreviousNodesOnPage === "function" ? a.getPreviousNodesOnPage() : c) ?? [];
  const hasBody = following.some((n) => n.headlineLevel == null);
  return !hasBody && previous.length > 0;
}

export function scaleTo(img: Img, maxW: number, maxH = 680): Img {
  const k = Math.min(1, maxW / img.width, maxH / img.height);
  return { image: img.image, width: img.width * k, height: img.height * k };
}
