// Esquema como SVG autónomo: colores resueltos, sin variables CSS ni fuentes externas.
import { LINE_H, descendants, edge, type Laid, type Laidout, type Measure } from "./outline";

// Mismos valores que app.css.
const COLORS = {
  claro: {
    pane: "#ffffff", raised: "#ececef", text: "#262628", accent: "#0067c0", on: "#ffffff",
    map: ["#1f6fc9", "#955e00", "#1e7f4c", "#8e3fae", "#bd3a47", "#0f7480"],
  },
  oscuro: {
    pane: "#1f1f1f", raised: "#26292d", text: "#cccccc", accent: "#0078d4", on: "#ffffff",
    map: ["#4f9cf5", "#e5a24a", "#5cc48a", "#c678dd", "#e06c75", "#56b6c2"],
  },
};

// Sin los caracteres de control que XML no admite.
const esc = (s: string) =>
  s.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const num = (n: number) => Math.round(n * 10) / 10;

export function outlineSvg(laid: Laidout, opts: { titulo: string; oscuro: boolean; measure: Measure }): string {
  const c = opts.oscuro ? COLORS.oscuro : COLORS.claro;
  const color = (l: Laid) => (l.depth === 0 ? c.accent : c.map[l.n.branch % c.map.length]);
  const pad = 24;
  const w = Math.ceil(laid.maxX - laid.minX + pad * 2), h = Math.ceil(laid.maxY - laid.minY + pad * 2);
  const x0 = num(laid.minX - pad), y0 = num(laid.minY - pad);

  const out = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${x0} ${y0} ${w} ${h}" font-family="Inter, system-ui, sans-serif">`,
    `<title>${esc(opts.titulo)}</title>`,
    `<rect x="${x0}" y="${y0}" width="${w}" height="${h}" fill="${c.pane}"/>`,
  ];
  for (const l of laid.items) {
    if (l.parent) out.push(`<path d="${edge(l)}" fill="none" stroke="${color(l)}" stroke-width="2" stroke-linecap="round" opacity="0.75"/>`);
    // El tramo que en la vista tapa el botón de contraer.
    if (l.kids.length) out.push(`<path d="M${num(l.x + l.w)} ${num(l.y + l.h / 2)} h20" stroke="${color(l)}" stroke-width="2" opacity="0.75"/>`);
  }
  for (const l of laid.items) {
    const root = l.depth === 0;
    out.push(`<rect x="${num(l.x)}" y="${num(l.y)}" width="${l.w}" height="${l.h}" rx="${root ? 12 : 9}" fill="${root ? c.accent : c.raised}" stroke="${color(l)}" stroke-width="${l.n.detail ? 1 : 1.5}"/>`);
    const y = l.y + l.h / 2 - ((l.lines.length - 1) * LINE_H) / 2;
    l.lines.forEach((line, i) => {
      // `textLength` fija el ancho medido aunque el visor use otra fuente.
      out.push(`<text x="${num(root ? l.x + l.w / 2 : l.x + 12)}" y="${num(y + i * LINE_H)}" dy="0.35em" font-size="${root ? 15 : 13}"${root ? ' font-weight="600" text-anchor="middle"' : ""} fill="${root ? c.on : c.text}" textLength="${num(opts.measure(line, root))}" lengthAdjust="spacingAndGlyphs">${esc(line)}</text>`);
    });
    if (l.collapsed && l.n.children.length) {
      const cx = num(l.x + l.w + 12), cy = num(l.y + l.h / 2);
      out.push(`<circle cx="${cx}" cy="${cy}" r="8" fill="${c.raised}" stroke="${color(l)}" stroke-width="1.5"/>`);
      out.push(`<text x="${cx}" y="${cy}" dy="0.35em" font-size="9" text-anchor="middle" fill="${c.text}">${descendants(l.n)}</text>`);
    }
  }
  out.push("</svg>");
  return out.join("\n");
}
