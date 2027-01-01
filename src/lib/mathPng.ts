// Fórmulas para las exportaciones: sintaxis `$...$` / `$$...$$` para marked y rasterizado de KaTeX a PNG.
import katex from "katex";
import { t } from "./i18n.svelte";
import type { MarkedExtension } from "marked";

/** Mismas reglas que la vista previa del editor. Tokens `math` (en línea) y `mathBlock`, ambos con `tex`. */
export const mathMarked: MarkedExtension = {
  extensions: [
    {
      name: "mathBlock",
      level: "block",
      start: (src: string) => src.match(/^ {0,3}\$\$/m)?.index,
      tokenizer(src: string) {
        const m = /^ {0,3}\$\$((?:(?!\n[ \t]*\n)[\s\S])+?)\$\$[ \t]*(?:\n+|$)/.exec(src);
        return m && m[1].trim() ? { type: "mathBlock", raw: m[0], tex: m[1].trim() } : undefined;
      },
    },
    {
      name: "math",
      level: "inline",
      start: (src: string) => src.match(/(?<!\\)\$/)?.index,
      tokenizer(src: string) {
        const m = /^\$(?!\$)(?!\s)([^$\n`]*?[^$\s\\`])\$(?!\$)/.exec(src);
        return m ? { type: "math", raw: m[0], tex: m[1] } : undefined;
      },
    },
  ],
};

/** PNG de la fórmula; medidas en puntos, `ascent`/`depth` respecto a la línea base. */
export type MathImage = { url: string; width: number; ascent: number; depth: number };

const SCALE = 4; // 1 pt = 4 px del canvas

type Op = { x: number; y: number; w: number; h: number; draw: (g: CanvasRenderingContext2D) => void };

async function svgImage(svg: SVGElement, w: number, h: number, color: string): Promise<HTMLImageElement> {
  const copy = svg.cloneNode(true) as SVGElement;
  copy.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  copy.setAttribute("width", String(w));
  copy.setAttribute("height", String(h));
  copy.setAttribute("style", `fill:${color};stroke:${color};stroke-width:1;font-size:${getComputedStyle(svg).fontSize}`);
  const img = new Image();
  img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(copy));
  await img.decode();
  return img;
}

// Se pinta recorriendo el DOM ya maquetado: un <foreignObject> contaminaría el canvas en WebKit.
async function paintOps(root: HTMLElement): Promise<Op[]> {
  const ops: Op[] = [];
  const range = document.createRange();
  for (const el of root.querySelectorAll<HTMLElement | SVGElement>("*")) {
    const css = getComputedStyle(el);
    if (css.visibility === "hidden") continue;
    const r = el.getBoundingClientRect();

    if (el instanceof SVGElement) {
      if (el.tagName.toLowerCase() !== "svg" || !r.width || !r.height) continue;
      // Raíces y flechas usan SVG enormes recortados por un antepasado con overflow:hidden
      let left = r.left, top = r.top, right = r.right, bottom = r.bottom;
      for (let p = el.parentElement; p && p !== root; p = p.parentElement) {
        if (getComputedStyle(p).overflow === "visible") continue;
        const c = p.getBoundingClientRect();
        left = Math.max(left, c.left); top = Math.max(top, c.top);
        right = Math.min(right, c.right); bottom = Math.min(bottom, c.bottom);
      }
      if (right <= left || bottom <= top) continue;
      const img = await svgImage(el, r.width, r.height, css.color);
      ops.push({
        x: left, y: top, w: right - left, h: bottom - top,
        draw: (g) => {
          g.save(); g.beginPath(); g.rect(left, top, right - left, bottom - top); g.clip();
          g.drawImage(img, r.left, r.top, r.width, r.height);
          g.restore();
        },
      });
      continue;
    }

    const rect = (x: number, y: number, w: number, h: number, color: string) => {
      if (w > 0 && h > 0) ops.push({ x, y, w, h, draw: (g) => { g.fillStyle = color; g.fillRect(x, y, w, h); } });
    };
    if (css.backgroundColor !== "rgba(0, 0, 0, 0)") rect(r.left, r.top, r.width, r.height, css.backgroundColor);
    const bt = parseFloat(css.borderTopWidth), bb = parseFloat(css.borderBottomWidth);
    const bl = parseFloat(css.borderLeftWidth), br = parseFloat(css.borderRightWidth);
    if (bt) rect(r.left, r.top, r.width, bt, css.borderTopColor);
    if (bb) rect(r.left, r.bottom - bb, r.width, bb, css.borderBottomColor);
    if (bl) rect(r.left, r.top, bl, r.height, css.borderLeftColor);
    if (br) rect(r.right - br, r.top, br, r.height, css.borderRightColor);

    for (const node of el.childNodes) {
      const text = node.nodeType === Node.TEXT_NODE ? node.textContent!.replace(/\u200b/g, "") : "";
      if (!text.trim()) continue;
      range.selectNodeContents(node);
      const t = range.getBoundingClientRect();
      const font = `${css.fontStyle} ${css.fontWeight} ${css.fontSize} ${css.fontFamily}`;
      const color = css.color;
      ops.push({
        x: t.left, y: t.top, w: t.width, h: t.height,
        draw: (g) => {
          g.font = font; g.fillStyle = color;
          g.fillText(text, t.left, t.top + g.measureText(text).fontBoundingBoxAscent);
        },
      });
    }
  }
  return ops;
}

export async function texToPng(tex: string, display: boolean, fontSize = 11): Promise<MathImage> {
  await import("katex/dist/katex.min.css");
  const host = document.createElement("div");
  host.style.cssText =
    `position:fixed;left:-100000px;top:0;width:max-content;white-space:nowrap;line-height:normal;color:#1f2328;font-size:${fontSize * SCALE}px`;
  host.innerHTML =
    katex.renderToString(tex, { displayMode: display, throwOnError: false, output: "html", trust: false }) +
    '<span style="display:inline-block;width:0;height:0"></span>'; // marca la línea base
  const block = host.querySelector<HTMLElement>(".katex-display");
  if (block) block.style.margin = "0";
  const marker = host.lastElementChild as HTMLElement;
  if (block) block.querySelector(".katex")!.appendChild(marker);
  document.body.appendChild(host);
  try {
    host.getBoundingClientRect(); // fuerza la maquetación para que se pidan las fuentes
    await document.fonts.ready;
    const ops = await paintOps(host);
    const baseline = marker.getBoundingClientRect().bottom;
    const pad = SCALE;
    const left = Math.min(...ops.map((o) => o.x)) - pad, right = Math.max(...ops.map((o) => o.x + o.w)) + pad;
    const top = Math.min(baseline, ...ops.map((o) => o.y)), bottom = Math.max(baseline, ...ops.map((o) => o.y + o.h));
    if (!ops.length) throw new Error(t("Fórmula vacía"));
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(right - left);
    canvas.height = Math.ceil(bottom - top);
    const g = canvas.getContext("2d")!;
    g.translate(-left, -top);
    for (const o of ops) o.draw(g);
    return {
      url: canvas.toDataURL("image/png"),
      width: canvas.width / SCALE,
      ascent: (baseline - top) / SCALE,
      depth: (canvas.height - (baseline - top)) / SCALE,
    };
  } finally {
    host.remove();
  }
}
