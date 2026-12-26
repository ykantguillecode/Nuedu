// Gráficas de los bloques ```grafica como SVG propio. Sin CSS: el mismo SVG va al editor, HTML y PDF.
import { t } from "./i18n.svelte";

const COLORS = ["#4e8ef7", "#f2994a", "#27ae60", "#eb5757", "#9b51e0", "#00a3a3"];
const W = 600, H = 320, LEFT = 44, RIGHT = 12, BOTTOM = 28;

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const list = (s: string) => s.split(",").map((v) => v.trim());
const fmt = (n: number) => String(Math.round(n * 100) / 100);

function parse(src: string) {
  let tipo = "barras", titulo = "", x: string[] = [];
  const series: { name: string; values: number[] }[] = [];
  for (const line of src.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const i = line.indexOf(":");
    if (i < 0) throw new Error(t("Línea sin «:»: {linea}", { linea: line.trim() }));
    const key = line.slice(0, i).trim(), val = line.slice(i + 1).trim();
    if (key === "tipo") tipo = val;
    else if (key === "titulo") titulo = val;
    else if (key === "x") x = list(val);
    else {
      const values = list(val).map((v) => {
        const n = v === "" ? NaN : Number(v);
        if (!Number.isFinite(n)) throw new Error(t("Valor no numérico en «{serie}»: {valor}", { serie: key, valor: v }));
        return n;
      });
      series.push({ name: key, values });
    }
  }
  if (!["barras", "linea", "puntos"].includes(tipo)) throw new Error(t("Tipo desconocido: {tipo} (barras, linea o puntos)", { tipo }));
  if (!x.length) throw new Error(t("Falta la línea «x:»"));
  if (!series.length) throw new Error(t("Falta al menos una serie"));
  for (const s of series) {
    if (s.values.length !== x.length) throw new Error(t("«{serie}» tiene {n} valores y «x» tiene {x}", { serie: s.name, n: s.values.length, x: x.length }));
  }
  return { tipo, titulo, x, series };
}

export function chartSvg(src: string, dark: boolean): string {
  const { tipo, titulo, x, series } = parse(src);
  const fg = dark ? "#d4d4d4" : "#333333", grid = dark ? "#444444" : "#dddddd";
  const text = (tx: number, ty: number, s: string, anchor = "middle", size = 12) =>
    `<text x="${fmt(tx)}" y="${fmt(ty)}" fill="${fg}" font-size="${size}" text-anchor="${anchor}">${esc(s)}</text>`;
  let out = titulo ? text(W / 2, 18, titulo, "middle", 15) : "";

  // Leyenda, saltando de línea si no cabe (ancho estimado por carácter)
  let lx = LEFT, ly = titulo ? 38 : 16;
  series.forEach((s, i) => {
    const width = 24 + s.name.length * 7;
    if (lx > LEFT && lx + width > W - RIGHT) { lx = LEFT; ly += 18; }
    out += `<rect x="${lx}" y="${ly - 9}" width="10" height="10" fill="${COLORS[i % COLORS.length]}"/>`;
    out += text(lx + 15, ly, s.name, "start");
    lx += width;
  });

  const top = ly + 16, bottom = H - BOTTOM;
  const all = series.flatMap((s) => s.values);
  let min = Math.min(0, ...all), max = Math.max(0, ...all);
  if (min === max) max = 1;
  // Paso "redondo" (1, 2 o 5 por potencia de 10) para unas 5 líneas de rejilla
  const raw = (max - min) / 5, mag = 10 ** Math.floor(Math.log10(raw));
  const step = mag * [1, 2, 5, 10].find((m) => m * mag >= raw)!;
  min = Math.floor(min / step) * step;
  max = Math.ceil(max / step) * step;
  const py = (v: number) => bottom - ((v - min) / (max - min)) * (bottom - top);

  for (let i = 0; i <= Math.round((max - min) / step); i++) {
    const v = min + i * step;
    out += `<line x1="${LEFT}" y1="${fmt(py(v))}" x2="${W - RIGHT}" y2="${fmt(py(v))}" stroke="${grid}"/>`;
    out += text(LEFT - 6, py(v) + 4, String(Number(v.toPrecision(12))), "end", 11);
  }

  const slot = (W - LEFT - RIGHT) / x.length;
  const px = (i: number) => LEFT + slot * (i + 0.5);
  x.forEach((label, i) => { out += text(px(i), H - 8, label); });

  series.forEach((s, si) => {
    const color = COLORS[si % COLORS.length];
    if (tipo === "barras") {
      const bw = (slot * 0.8) / series.length;
      s.values.forEach((v, i) => {
        const bx = px(i) - slot * 0.4 + bw * si;
        out += `<rect class="barra" x="${fmt(bx)}" y="${fmt(Math.min(py(v), py(0)))}" width="${fmt(bw)}" height="${fmt(Math.abs(py(v) - py(0)))}" fill="${color}"/>`;
      });
      return;
    }
    if (tipo === "linea") {
      const points = s.values.map((v, i) => `${fmt(px(i))},${fmt(py(v))}`).join(" ");
      out += `<polyline points="${points}" fill="none" stroke="${color}" stroke-width="2"/>`;
    }
    s.values.forEach((v, i) => { out += `<circle cx="${fmt(px(i))}" cy="${fmt(py(v))}" r="3.5" fill="${color}"/>`; });
  });

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Inter Variable, Inter" role="img" aria-label="${esc(titulo || t("Gráfica"))}">${out}</svg>`;
}
