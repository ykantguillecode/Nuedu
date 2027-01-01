// Trazos del lienzo. Las listas son inmutables: deshacer guarda la anterior.
export type Punto = [number, number, number]; // x, y, presión
export type Trazo = { puntos: Punto[]; color: string; grosor: number; d: string };
export type Lienzo = { ancho: number; alto: number; trazos: Trazo[] };
export type Caja = { x1: number; y1: number; x2: number; y2: number };
export type Historia = { pasado: Trazo[][]; trazos: Trazo[]; futuro: Trazo[][] };

export const historia = (trazos: Trazo[]): Historia => ({ pasado: [], trazos, futuro: [] });
export const anotar = (h: Historia, trazos: Trazo[]): Historia => ({ pasado: [...h.pasado, h.trazos], trazos, futuro: [] });
export const deshacer = (h: Historia): Historia =>
  h.pasado.length ? { pasado: h.pasado.slice(0, -1), trazos: h.pasado.at(-1)!, futuro: [h.trazos, ...h.futuro] } : h;
export const rehacer = (h: Historia): Historia =>
  h.futuro.length ? { pasado: [...h.pasado, h.trazos], trazos: h.futuro[0], futuro: h.futuro.slice(1) } : h;

function distancia(x: number, y: number, a: Punto, b: Punto) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  const k = l2 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l2)) : 0;
  return Math.hypot(x - a[0] - k * dx, y - a[1] - k * dy);
}

/** Trazos a menos de `radio` del punto, contando su grosor. */
export function tocados(trazos: Trazo[], x: number, y: number, radio: number): Set<Trazo> {
  return new Set(trazos.filter((t) => t.puntos.some((a, i) => {
    const b = t.puntos[i + 1] ?? a;
    return distancia(x, y, a, b) <= radio + (t.grosor * Math.max(a[2], b[2])) / 2;
  })));
}

export function limites(trazos: Iterable<Trazo>): Caja {
  const c = { x1: Infinity, y1: Infinity, x2: -Infinity, y2: -Infinity };
  for (const t of trazos) {
    for (const [x, y] of t.puntos) {
      c.x1 = Math.min(c.x1, x); c.y1 = Math.min(c.y1, y); c.x2 = Math.max(c.x2, x); c.y2 = Math.max(c.y2, y);
    }
  }
  return c;
}

/** Trazos enteros dentro de la caja, arrastrada en cualquier sentido. */
export function dentro(trazos: Trazo[], c: Caja): Set<Trazo> {
  const [x1, x2] = [Math.min(c.x1, c.x2), Math.max(c.x1, c.x2)];
  const [y1, y2] = [Math.min(c.y1, c.y2), Math.max(c.y1, c.y2)];
  return new Set(trazos.filter((t) => t.puntos.every(([x, y]) => x >= x1 && x <= x2 && y >= y1 && y <= y2)));
}

/** Los movidos salen con `d` vacío: lo recalcula `tinta_contornos`. */
export function mover(trazos: Trazo[], elegidos: Set<Trazo>, dx: number, dy: number): Trazo[] {
  return trazos.map((t) => elegidos.has(t) ? { ...t, puntos: t.puntos.map(([x, y, p]): Punto => [x + dx, y + dy, p]), d: "" } : t);
}
