import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { Punto } from "../canvas/model";

/** x, y, presión, segundos desde el inicio del trazo. */
export type Entrada = [number, number, number, number];
export type Lapiz = { presion: number | null; borrador: boolean };

export const tinta = {
  trazar: (entradas: Entrada[], grosor: number, fin: boolean) =>
    invoke<{ puntos: Punto[]; d: string }>("tinta_trazar", { entradas, grosor, fin }),
  contornos: (trazos: [Punto[], number][]) => invoke<string[]>("tinta_contornos", { trazos }),
  /** Presión del lápiz en Linux; devuelve cómo dejar de escuchar. */
  alLapiz: (f: (l: Lapiz) => void) => listen<Lapiz>("lapiz", (e) => f(e.payload)),
};
