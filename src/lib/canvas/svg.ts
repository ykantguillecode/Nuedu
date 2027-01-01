// El lienzo es un SVG normal: se ve en las notas y guarda los puntos para seguir editándolo.
import type { Lienzo, Punto, Trazo } from "./model";

const n = (v: number, d = 100) => Math.round(v * d) / d;

export function aSvg(l: Lienzo): string {
  const paths = l.trazos.map((t) =>
    `<path d="${t.d}" fill="${t.color}" data-p="${t.puntos.map(([x, y, p]) => `${n(x)},${n(y)},${n(p, 1000)}`).join(" ")}" data-g="${t.grosor}"/>\n`);
  return `<svg xmlns="http://www.w3.org/2000/svg" data-nuedu-lienzo="1" width="${l.ancho}" height="${l.alto}" viewBox="0 0 ${l.ancho} ${l.alto}">\n` +
    `<rect width="100%" height="100%" fill="#ffffff"/>\n${paths.join("")}</svg>\n`;
}

const numero = (s: string | null, min: number, max: number) => {
  const v = s?.trim() ? Number(s) : NaN;
  return v >= min && v <= max ? v : null;
};

/**
 * Solo lee puntos, grosor, color y tamaño; `d` se ignora (sale con `d` vacío).
 * null si hay cualquier cosa que al guardar se perdería: se abre como imagen.
 */
export function deSvg(texto: string): Lienzo | null {
  const svg = new DOMParser().parseFromString(texto, "image/svg+xml").documentElement;
  if (svg?.localName !== "svg" || svg.getAttribute("data-nuedu-lienzo") !== "1") return null;
  const ancho = numero(svg.getAttribute("width"), 1, 100_000), alto = numero(svg.getAttribute("height"), 1, 100_000);
  const [fondo, ...resto] = Array.from(svg.children);
  if (ancho === null || alto === null || fondo?.localName !== "rect") return null;
  const trazos: Trazo[] = [];
  for (const el of resto) {
    const color = el.getAttribute("fill"), grosor = numero(el.getAttribute("data-g"), 0.1, 100);
    if (el.localName !== "path" || el.children.length || el.getAttribute("transform") !== null) return null;
    if (grosor === null || !color || !/^#[0-9a-f]{6}$/i.test(color)) return null;
    const puntos: Punto[] = [];
    for (const terna of (el.getAttribute("data-p") ?? "").split(" ")) {
      const [x, y, p, ...mas] = terna.split(",");
      const punto = [numero(x, -1e6, 1e6), numero(y ?? null, -1e6, 1e6), numero(p ?? null, 0, 1)];
      if (mas.length || punto.includes(null)) return null;
      puntos.push(punto as Punto);
    }
    trazos.push({ puntos, color, grosor, d: "" });
  }
  return { ancho, alto, trazos };
}
