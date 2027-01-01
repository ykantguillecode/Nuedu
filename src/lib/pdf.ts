import { PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber, PDFString, PDFHexString, StandardFonts, rgb } from "pdf-lib";
import { loadImage, parseAlt, toBase64 } from "./exportHtml";
import { embedKind } from "./fileKinds";
import { splitFm } from "./frontmatter";
import { texToPng } from "./mathPng";
import { locale, t as tr } from "./i18n.svelte";
import { md, MARGIN_X, MARGIN_TOP, MARGIN_BOTTOM, CONTENT_W, clean, blocks, assemble, pageBreakBefore, scaleTo, ASCENDER_EM, type Slot, type Img } from "./pdfBlocks";

/** `path`: ruta de la nota, para resolver sus imágenes relativas. */
export type PdfNote = { title: string; icon: string; content: string; group?: string; path?: string };
type PdfOptions = { coverTitle?: string };

const FONT_FILES = {
  normal: "Inter-Regular.ttf",
  bold: "Inter-Bold.ttf",
  italics: "Inter-Italic.ttf",
  bolditalics: "Inter-BoldItalic.ttf",
};

// ---------- pdfmake y fuentes ----------
let pdfMakeP: Promise<any> | null = null;

function loadPdfMake(): Promise<any> {
  pdfMakeP ??= (async () => {
    const mod: any = await import("pdfmake/build/pdfmake");
    const pm = mod.default ?? mod;
    const vfs: Record<string, string> = {};
    for (const f of Object.values(FONT_FILES)) {
      const res = await fetch(`/fonts/${f}`);
      if (!res.ok) throw new Error(tr("Falta la fuente {ruta}", { ruta: `static/fonts/${f}` }));
      vfs[f] = toBase64(await res.arrayBuffer());
    }
    if (typeof pm.addVirtualFileSystem === "function") pm.addVirtualFileSystem(vfs);
    else pm.vfs = { ...(pm.vfs ?? {}), ...vfs };
    pm.addFonts({ Inter: FONT_FILES });
    return pm;
  })();
  return pdfMakeP;
}

// ---------- recursos ----------
/** pdfmake solo entiende PNG y JPEG; el resto (svg, webp, gif) pasa por un canvas. */
async function pdfImage(src: string, notePath: string, px: number | null): Promise<Img | null> {
  let url = await loadImage(src, notePath);
  if (!url) return null;
  try {
    const el = new Image();
    el.src = url;
    await el.decode();
    const w = el.naturalWidth || 300, h = el.naturalHeight || 150;
    if (!/^data:image\/(png|jpe?g)[;,]/.test(url)) {
      const c = document.createElement("canvas");
      const k = url.startsWith("data:image/svg") ? 3 : 1;
      c.width = w * k;
      c.height = h * k;
      c.getContext("2d")!.drawImage(el, 0, 0, c.width, c.height);
      url = c.toDataURL("image/png");
    }
    const width = (px ?? w) * 0.75; // px CSS -> puntos
    return scaleTo({ image: url, width, height: (width * h) / w }, CONTENT_W);
  } catch {
    return null; // formato ilegible o imagen remota sin CORS
  }
}

/** Deja en cada token de imagen o fórmula su recurso ya rasterizado. */
async function prepare(tokens: any[], notePath: string) {
  const found: any[] = [];
  md.walkTokens(tokens, (t: any) => {
    if (t.type === "image" || t.type === "math" || t.type === "mathBlock") found.push(t);
  });
  for (const t of found) {
    if (t.type === "image") {
      if (embedKind(t.href) !== "image") continue; // pdfBlocks lo deja como enlace
      t.img = await pdfImage(t.href, notePath, parseAlt(t.text).width);
    } else {
      try {
        t.png = await texToPng(t.tex, t.type === "mathBlock");
      } catch (e) {
        console.warn("No se pudo dibujar la fórmula", t.tex, e); // queda como texto
      }
    }
  }
}

async function drawMath(doc: PDFDocument, slots: Slot[]) {
  if (!slots.length) return;
  for (const page of doc.getPages()) {
    const annots = page.node.lookupMaybe(PDFName.of("Annots"), PDFArray);
    if (!annots) continue;
    for (const ref of annots.asArray()) {
      const annot = doc.context.lookup(ref, PDFDict);
      const uri = annot.lookupMaybe(PDFName.of("A"), PDFDict)?.lookup(PDFName.of("URI"));
      if (!(uri instanceof PDFString || uri instanceof PDFHexString)) continue;
      const m = /^nuedu-math:(\d+)$/.exec(uri.decodeText());
      const slot = m && slots[Number(m[1])];
      if (!slot) continue;
      const rect = annot.lookup(PDFName.of("Rect"), PDFArray);
      const [x1, y1, , y2] = [0, 1, 2, 3].map((i) => rect.lookup(i, PDFNumber).asNumber());
      const baseline = Math.max(y1, y2) - ASCENDER_EM * slot.size;
      page.drawImage(await doc.embedPng(slot.url), {
        x: x1, y: baseline - slot.depth, width: slot.width, height: slot.ascent + slot.depth,
      });
      page.node.removeAnnot(ref as any);
    }
  }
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

async function noteDoc(n: PdfNote, slots: Slot[]) {
  const png = n.icon ? emojiPng(n.icon) : null;
  const title = clean(n.title);
  const body = n.content.slice(splitFm(n.content).bodyStart);
  const tokens = md.lexer(body) as any[];
  await prepare(tokens, n.path ?? "");
  const items = blocks(tokens, { cols: null, slots });
  const content = items.length ? assemble(items) : [{ text: tr("(nota vacía)"), italics: true, color: "#8b8b8b" }];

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
  const date = new Date().toLocaleDateString(locale(), { day: "numeric", month: "long", year: "numeric" });
  const content: any[] = [
    { text: clean(title), fontSize: 30, bold: true, margin: [0, 150, 0, 6] },
    { text: tr("{n} notas · {fecha}", { n: notes.length, fecha: date }), color: "#6b7280", margin: [0, 0, 0, 28] },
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
  const slots: Slot[] = [];
  for (const n of notes) parts.push(await render(pm, await noteDoc(n, slots)));

  const out = await PDFDocument.create();
  for (const bytes of parts) {
    const src = await PDFDocument.load(bytes);
    const pages = await out.copyPages(src, src.getPageIndices());
    pages.forEach((p) => out.addPage(p));
  }

  await drawMath(out, slots);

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
  out.setTitle(clean(opts.coverTitle ?? notes[0]?.title ?? tr("Apuntes")));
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