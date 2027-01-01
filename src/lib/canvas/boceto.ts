// De un boceto a un bloque `grafica`: solo geometría sobre los trazos suavizados, sin modelos.
import { t } from "../i18n.svelte";
import { limites, type Punto, type Trazo } from "./model";

/** Zona que abarcan los ejes, en coordenadas de la hoja (`abajo` > `arriba`). */
export type Ejes = { izq: number; der: number; abajo: number; arriba: number; trazos?: Trazo[] };
export type Rango = { xmin: number; xmax: number; ymin: number; ymax: number };

/** Trazo casi recto, de la longitud de su cuerda, y tumbado o de pie (±15°). */
function recta(trazo: Trazo) {
  const a = trazo.puntos[0], b = trazo.puntos.at(-1)!;
  const dx = b[0] - a[0], dy = b[1] - a[1], largo = Math.hypot(dx, dy);
  if (!largo || trazo.puntos.some(([x, y]) => Math.abs((x - a[0]) * dy - (y - a[1]) * dx) / largo > largo * 0.05)) return null;
  const grados = (Math.atan2(Math.abs(dy), Math.abs(dx)) * 180) / Math.PI;
  if (grados > 15 && grados < 75) return null;
  return { trazo, largo, tumbado: grados <= 15 };
}

/** Los dos trazos rectos más largos, uno tumbado y otro de pie; null si no están claros. */
export function ejes(trazos: Trazo[]): Ejes | null {
  const c = limites(trazos);
  const rectas = trazos.map(recta).filter((r) => r !== null).sort((a, b) => b.largo - a.largo);
  const h = rectas.find((r) => r.tumbado && r.largo > (c.x2 - c.x1) * 0.5);
  const v = rectas.find((r) => !r.tumbado && r.largo > (c.y2 - c.y1) * 0.5);
  if (!h || !v) return null;
  const x = limites([h.trazo]), y = limites([v.trazo]);
  return { izq: x.x1, der: x.x2, arriba: y.y1, abajo: y.y2, trazos: [h.trazo, v.trazo] };
}

/** Puntos ordenados por x, sin los temblores hacia atrás; lanza si la curva vuelve. */
function enX(puntos: Punto[], holgura: number): Punto[] {
  const orden = puntos[0][0] <= puntos.at(-1)![0] ? puntos : [...puntos].reverse();
  const salida = [orden[0]];
  for (const p of orden) {
    const max = salida.at(-1)![0];
    if (p[0] < max - holgura) throw new Error(t("Una curva vuelve hacia atrás en x: cada x solo puede tener un valor"));
    if (p[0] > max) salida.push(p);
  }
  return salida;
}

function altura(curva: Punto[], x: number) {
  const i = curva.findIndex((p) => p[0] >= x);
  if (i <= 0) return curva[i < 0 ? curva.length - 1 : 0][1];
  const a = curva[i - 1], b = curva[i];
  return a[1] + ((x - a[0]) / (b[0] - a[0])) * (b[1] - a[1]);
}

/** Bloque `grafica` de tipo línea con 10 puntos por curva, en el tramo de x que comparten todas. */
export function aGrafica(trazos: Trazo[], e: Ejes, r: Rango): string {
  const ancho = e.der - e.izq, alto = e.abajo - e.arriba;
  if (!(ancho > 0 && alto > 0 && Object.values(r).every(Number.isFinite) && r.xmin !== r.xmax && r.ymin !== r.ymax))
    throw new Error(t("Revisa los ejes: el mínimo y el máximo tienen que ser números distintos"));
  const curvas = trazos.filter((v) => {
    if (e.trazos?.includes(v)) return false;
    const c = limites([v]);
    // shortcut: rótulos y marcas son trazos cortos, y un eje dibujado en L va pegado al borde.
    const borde = v.puntos.every(([x, y]) => x < e.izq + ancho * 0.05 || y > e.abajo - alto * 0.05);
    return !borde && c.x2 - c.x1 >= ancho * 0.2;
  }).map((v) => enX(v.puntos, ancho * 0.02));
  if (!curvas.length) throw new Error(t("No se encontró ninguna curva dentro de los ejes"));
  const desde = Math.max(e.izq, ...curvas.map((c) => c[0][0]));
  const hasta = Math.min(e.der, ...curvas.map((c) => c.at(-1)![0]));
  if (hasta <= desde) throw new Error(t("Las curvas no comparten ningún tramo de x"));
  const xs = Array.from({ length: 10 }, (_, i) => desde + ((hasta - desde) * i) / 9);
  const cifras = (v: number) => String(Number(v.toPrecision(4)));
  const x = xs.map((v) => cifras(r.xmin + ((v - e.izq) / ancho) * (r.xmax - r.xmin)));
  const series = curvas.map((c, i) =>
    `${t("Curva {n}", { n: i + 1 })}: ${xs.map((v) => cifras(r.ymin + ((e.abajo - altura(c, v)) / alto) * (r.ymax - r.ymin))).join(", ")}`);
  return ["```grafica", "tipo: linea", `x: ${x.join(", ")}`, ...series, "```"].join("\n");
}
