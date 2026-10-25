import { marked } from "marked";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { splitFm } from "./frontmatter";

export type PdfNote = { title: string; icon: string; content: string; group?: string };
export type PdfOptions = { coverTitle?: string };

// A4 en puntos (595.28 x 841.89), márgenes de unos 2 cm
const MARGIN_X = 57;
const MARGIN_TOP = 78;
const MARGIN_BOTTOM = 62;
const CONTENT_W = 595.28 - MARGIN_X * 2;

const COLS_RE = /^<!--\s*cols:\s*([\d,\s]+?)\s*-->$/;
const EMOJI = /[\p{Extended_Pictographic}\p{Emoji_Modifier}\uFE0F\u200D\u20E3]/gu;
const FONT_FILES = {
  normal: "Inter-Regular.ttf",
  bold: "Inter-Bold.ttf",
  italics: "Inter-Italic.ttf",
  bolditalics: "Inter-BoldItalic.ttf",
};

// ---------- pdfmake y fuentes ----------
let pdfMakeP: Promise<any> | null = null;

function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

function loadPdfMake(): Promise<any> {
  pdfMakeP ??= (async () => {
    const mod: any = await import("pdfmake/build/pdfmake");
    const pm = mod.default ?? mod;
    const vfs: Record<string, string> = {};
    for (const f of Object.values(FONT_FILES)) {
      const res = await fetch(`/fonts/${f}`);
      if (!res.ok) throw new Error(`Falta la fuente static/fonts/${f}`);
      vfs[f] = toBase64(await res.arrayBuffer());
    }
    if (typeof pm.addVirtualFileSystem === "function") pm.addVirtualFileSystem(vfs);
    else pm.vfs = { ...(pm.vfs ?? {}), ...vfs };
    pm.addFonts({ Inter: FONT_FILES });
    return pm;
  })();
  return pdfMakeP;
}

// ---------- texto ----------
type St = { bold?: boolean; italics?: boolean; decoration?: string; color?: string; background?: string; link?: string };

const strip = (s: string) => s.replace(EMOJI, "");
const unesc = (s: string) =>
  s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
const clean = (s: string) => strip(unesc(s));
const run = (text: string, st: St) => ({ text: clean(text), ...st });

function inlineRuns(tokens: any[] | undefined, st: St = {}): any[] {
  const out: any[] = [];
  for (const t of tokens ?? []) {
    switch (t.type) {
      case "strong": out.push(...inlineRuns(t.tokens, { ...st, bold: true })); break;
      case "em": out.push(...inlineRuns(t.tokens, { ...st, italics: true })); break;
      case "del": out.push(...inlineRuns(t.tokens, { ...st, decoration: "lineThrough" })); break;
      case "link":
        out.push(...inlineRuns(t.tokens, { ...st, link: t.href, color: "#1a56c4", decoration: "underline" }));
        break;
      case "codespan": out.push(run(t.text, { ...st, background: "#eceff3" })); break;
      case "br": out.push({ text: "\n" }); break;
      case "image":
        out.push(run(`[imagen${t.text ? ": " + t.text : ""}]`, { ...st, italics: true, color: "#8b8b8b" }));
        break;
      case "html":
        if (/^<br\s*\/?>$/i.test(String(t.raw ?? "").trim())) out.push({ text: "\n" });
        break;
      default:
        if (t.tokens) out.push(...inlineRuns(t.tokens, st));
        else out.push(run(t.text ?? t.raw ?? "", st));
    }
  }
  return out;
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

function tableNode(t: any, cols: number[] | null) {
  const n = t.header.length;
  const head = t.header.map((c: any) => ({
    text: inlineRuns(c.tokens, { bold: true }),
    fillColor: "#eef1f5",
    alignment: c.align ?? undefined,
  }));
  const rows = t.rows.map((r: any[]) =>
    r.map((c: any) => ({ text: inlineRuns(c.tokens), alignment: c.align ?? undefined }))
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

function blocks(tokens: any[], st: { cols: number[] | null }): Item[] {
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
          { text: inlineRuns(t.tokens, { bold: true }), fontSize: H_SIZE[d], color: "#111827", margin: [0, H_TOP[d], 0, 5] },
          0,
          d
        );
        break;
      }

      case "paragraph":
      case "text": {
        const runs = inlineRuns(t.tokens ?? [{ type: "text", text: t.text }]);
        mk("block", { text: runs.length ? runs : " ", margin: [0, 0, 0, 7] }, String(t.raw ?? "").length);
        break;
      }

      case "list": {
        const items = t.items.map((it: any) => {
          const inner = blocks(it.tokens, { cols: null }).map((i) => i.node);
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

      case "code": {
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
        const inner = blocks(t.tokens, { cols: null }).map((i) => [{ ...i.node, color: "#4b5563" }]);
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
        mk("table", tableNode(t, cols), 0);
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
function assemble(items: Item[]): any[] {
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

function pageBreakBefore(node: any, a: any, _b?: any, c?: any): boolean {
  if (node.headlineLevel == null) return false;
  const following: any[] = (typeof a?.getFollowingNodesOnPage === "function" ? a.getFollowingNodesOnPage() : a) ?? [];
  const previous: any[] = (typeof a?.getPreviousNodesOnPage === "function" ? a.getPreviousNodesOnPage() : c) ?? [];
  const hasBody = following.some((n) => n.headlineLevel == null);
  return !hasBody && previous.length > 0;
}

// ---------- documentos ----------
function emojiPng(icon: string): string | null {
  try {
    const c = document.createElement("canvas");
    c.width = c.height = 96;
    const g = c.getContext("2d");
    if (!g) return null;
    g.font = '72px "Noto Color Emoji","Apple Color Emoji","Segoe UI Emoji",sans-serif';
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(icon, 48, 52);
    return c.toDataURL("image/png");
  } catch {
    return null;
  }
}

const baseDoc = {
  pageSize: "A4",
  pageMargins: [MARGIN_X, MARGIN_TOP, MARGIN_X, MARGIN_BOTTOM],
  defaultStyle: { font: "Inter", fontSize: 11, lineHeight: 1.35, color: "#1f2328" },
};

function noteDoc(n: PdfNote) {
  const png = n.icon ? emojiPng(n.icon) : null;
  const title = clean(n.title);
  const body = n.content.slice(splitFm(n.content).bodyStart);
  const items = blocks(marked.lexer(body) as any[], { cols: null });
  const content = items.length ? assemble(items) : [{ text: "(nota vacía)", italics: true, color: "#8b8b8b" }];

  const row: any[] = [];
  if (png) row.push({ image: png, width: 16, height: 16, margin: [0, -1, 0, 0] });
  row.push({ text: title, fontSize: 10.5, bold: true, color: "#374151", width: "*" });

  return {
    ...baseDoc,
    info: { title },
    header: () => ({
      margin: [MARGIN_X, 26, MARGIN_X, 0],
      stack: [
        { columns: row, columnGap: 6 },
        { canvas: [{ type: "line", x1: 0, y1: 6, x2: CONTENT_W, y2: 6, lineWidth: 0.6, lineColor: "#d5d9e0" }] },
      ],
    }),
    content,
    pageBreakBefore,
  };
}

function coverDoc(title: string, notes: PdfNote[]) {
  const date = new Date().toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" });
  const content: any[] = [
    { text: clean(title), fontSize: 30, bold: true, margin: [0, 150, 0, 6] },
    { text: `${notes.length} notas · ${date}`, color: "#6b7280", margin: [0, 0, 0, 28] },
  ];
  const groups = new Map<string, PdfNote[]>();
  for (const n of notes) {
    const g = n.group ?? "";
    groups.set(g, [...(groups.get(g) ?? []), n]);
  }
  for (const [g, list] of groups) {
    if (g) content.push({ text: clean(g), bold: true, fontSize: 13, margin: [0, 10, 0, 4] });
    content.push({ ul: list.map((n) => clean(n.title)), margin: [0, 0, 0, 6] });
  }
  return { ...baseDoc, info: { title: clean(title) }, content };
}

async function render(pm: any, dd: any): Promise<Uint8Array> {
  return new Uint8Array(await pm.createPdf(dd).getBuffer());
}

// ---------- API pública ----------
export async function buildPdf(notes: PdfNote[], opts: PdfOptions = {}): Promise<Uint8Array> {
  const pm = await loadPdfMake();
  const parts: Uint8Array[] = [];
  if (opts.coverTitle && notes.length > 1) parts.push(await render(pm, coverDoc(opts.coverTitle, notes)));
  for (const n of notes) parts.push(await render(pm, noteDoc(n)));

  const out = await PDFDocument.create();
  for (const bytes of parts) {
    const src = await PDFDocument.load(bytes);
    const pages = await out.copyPages(src, src.getPageIndices());
    pages.forEach((p) => out.addPage(p));
  }

  const font = await out.embedFont(StandardFonts.Helvetica);
  const all = out.getPages();
  all.forEach((p, i) => {
    const text = `${i + 1} / ${all.length}`;
    p.drawText(text, {
      x: p.getWidth() - MARGIN_X - font.widthOfTextAtSize(text, 9),
      y: 28,
      size: 9,
      font,
      color: rgb(0.5, 0.52, 0.56),
    });
  });
  out.setTitle(clean(opts.coverTitle ?? notes[0]?.title ?? "Apuntes"));
  return await out.save();
}

export async function savePdf(bytes: Uint8Array, suggestedName: string): Promise<string | null> {
  const { save } = await import("@tauri-apps/plugin-dialog");
  const { writeFile } = await import("@tauri-apps/plugin-fs");
  const dest = await save({
    defaultPath: `${suggestedName}.pdf`,
    filters: [{ name: "PDF", extensions: ["pdf"] }],
  });
  if (!dest) return null;
  await writeFile(dest, bytes);
  return dest;
}