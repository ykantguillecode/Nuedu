// Exportación a HTML autocontenido: MathML, gráficas SVG, imágenes en data: e Inter incrustada.
import katex from "katex";
import { Marked, type Token } from "marked";
import { chartSvg } from "./chart";
import { embedKind, srcName } from "./fileKinds";
import { splitFm } from "./frontmatter";
import { imageUrl } from "./images";
import { mathMarked } from "./mathPng";
import { i18n, t as tr } from "./i18n.svelte";

export function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** `alt|300` -> texto alternativo y ancho en px. */
export function parseAlt(text: string): { alt: string; width: number | null } {
  const m = /^(.*?)\|\s*(\d+)\s*$/.exec(text);
  return m ? { alt: m[1], width: Number(m[2]) } : { alt: text, width: null };
}

/** La imagen como data: URL; null si no se puede leer. */
export async function loadImage(src: string, notePath: string): Promise<string | null> {
  if (src.startsWith("data:")) return src;
  try {
    const res = await fetch(imageUrl(src, notePath));
    if (!res.ok) return null;
    const blob = await res.blob();
    if (!blob.type.startsWith("image/")) return null;
    return `data:${blob.type};base64,${toBase64(await blob.arrayBuffer())}`;
  } catch {
    return null;
  }
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const math = (tex: string, display: boolean) =>
  katex.renderToString(tex, { displayMode: display, throwOnError: false, output: "mathml", trust: false });

const md = new Marked(mathMarked, {
  renderer: {
    image(token: any) {
      const { alt, width } = parseAlt(token.text);
      // Vídeo, audio, PDF…: un enlace; ni <img> roto ni el fichero en base64
      if (embedKind(token.href) !== "image") return `<a href="${esc(token.href)}">${esc(alt || srcName(token.href))}</a>`;
      // Sin data: (URL remota o fichero ilegible) se deja la referencia original
      const src = token.dataUrl ?? token.href;
      return `<img src="${esc(src)}" alt="${esc(alt)}"${width ? ` width="${width}"` : ""}>`;
    },
    code(token: any) {
      if (token.lang !== "grafica") return false;
      try {
        return `<figure>${chartSvg(token.text, false)}</figure>\n`;
      } catch (e) {
        return `<pre>${esc(tr("Gráfica no válida: {error}", { error: (e as Error).message }))}\n\n${esc(token.text)}</pre>\n`;
      }
    },
  },
});
md.use({
  extensions: [
    { name: "math", renderer: (t: any) => math(t.tex, false) },
    { name: "mathBlock", renderer: (t: any) => math(t.tex, true) },
  ],
});

async function fontFaces(): Promise<string> {
  const faces = [["Regular", 400, "normal"], ["Bold", 700, "normal"], ["Italic", 400, "italic"], ["BoldItalic", 700, "italic"]] as const;
  const css = await Promise.all(faces.map(async ([name, weight, style]) => {
    const res = await fetch(`/fonts/Inter-${name}.ttf`);
    if (!res.ok) throw new Error(tr("Falta la fuente {ruta}", { ruta: `static/fonts/Inter-${name}.ttf` }));
    const data = toBase64(await res.arrayBuffer());
    return `@font-face{font-family:Inter;font-weight:${weight};font-style:${style};src:url(data:font/ttf;base64,${data}) format("truetype")}`;
  }));
  return css.join("\n");
}

const CSS = `
body{font-family:Inter,sans-serif;line-height:1.6;color:#1f2328;max-width:46rem;margin:2rem auto;padding:0 1rem}
h1,h2,h3{line-height:1.25}
img,svg{max-width:100%;height:auto}
figure{margin:1em 0}
table{border-collapse:collapse}
th,td{border:1px solid #d5d9e0;padding:.3em .6em}
th{background:#eef1f5}
pre,code{background:#f3f4f6;border-radius:4px}
pre{padding:.8em 1em;overflow:auto}
code{padding:.1em .3em}
pre code{padding:0}
blockquote{margin-left:0;padding-left:1em;border-left:3px solid #c3c9d2;color:#4b5563}
a{color:#1a56c4}
`;

export async function renderHtml(source: string, notePath: string): Promise<string> {
  const body = source.slice(splitFm(source).bodyStart);
  const tokens = md.lexer(body);
  const images: Promise<void>[] = [];
  md.walkTokens(tokens, (t: Token) => {
    if (t.type === "image" && !/^(https?:)?\/\//i.test(t.href) && embedKind(t.href) === "image") {
      images.push(loadImage(t.href, notePath).then((url) => { (t as any).dataUrl = url; }));
    }
  });
  await Promise.all(images);

  const h1 = tokens.find((t: any) => t.type === "heading" && t.depth === 1) as any;
  const title = h1?.text ?? notePath.split(/[\\/]/).pop()!.replace(/\.md$/i, "");
  return `<!doctype html>
<html lang="${i18n.lang}">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="script-src 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<style>
${await fontFaces()}${CSS}</style>
</head>
<body>
${md.parser(tokens)}</body>
</html>
`;
}
