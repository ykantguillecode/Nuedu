// Frontera con los plugins: quién habla y qué puede hacer. Sin estado de la app, para probarlo.

/** Método de la API -> permiso que exige (null: ninguno). Lo que no está aquí no existe. */
export const METODOS: Record<string, string | null> = {
  "nota.leer": "nota.leer",
  "nota.insertar": "nota.escribir",
  "nota.reemplazar": "nota.escribir",
  "boveda.listar": "boveda.leer",
  "boveda.leer": "boveda.leer",
  "boveda.crear": "boveda.escribir",
  "ui.comando": null,
  "ui.panel": null,
  "ui.aviso": null,
  "datos.leer": null,
  "datos.guardar": null,
};

export type Env = Record<string, (...args: string[]) => unknown>;
export type Respuesta = { nuedu: 1; id: number; ok: boolean; valor?: unknown; error?: string };

/** El origen de un iframe sandbox es siempre "null": solo vale la ventana que envía. */
export function identificar<T extends { el: { contentWindow: unknown } }>(frames: Iterable<T>, source: unknown): T | undefined {
  if (source) for (const f of frames) if (f.el.contentWindow === source) return f;
}

/** Atiende un mensaje; null si no es una petición bien formada. */
export async function atender(permisos: string[], env: Env, msg: any): Promise<Respuesta | null> {
  if (msg?.nuedu !== 1 || typeof msg.id !== "number" || typeof msg.metodo !== "string") return null;
  const { id, metodo, args } = msg;
  const no = (error: string): Respuesta => ({ nuedu: 1, id, ok: false, error });
  if (!Object.hasOwn(METODOS, metodo)) return no("Método desconocido");
  const permiso = METODOS[metodo];
  if (permiso && !permisos.includes(permiso)) return no(`Falta el permiso ${permiso}`);
  if (!Array.isArray(args) || !args.every((a) => typeof a === "string")) return no("Argumentos no válidos");
  try {
    return { nuedu: 1, id, ok: true, valor: await env[metodo](...args) };
  } catch (e) {
    return no(e instanceof Error ? e.message : String(e));
  }
}

/** Ruta absoluta de una nota de la bóveda, solo si `rel` es exactamente una de las conocidas. */
export function rutaNota(rel: string, root: string, notas: string[]): string {
  const path = `${root}/${rel}`;
  if (!notas.includes(path)) throw new Error("No existe esa nota");
  return path;
}

// Cualquier forma que el WebView trate como remota: `http:`, `https:`, `//host` y con barras invertidas.
const URL_REMOTA = /https?:[^\s)>\]"'`]*|(?<![\w:\\/])[\\/]{2}[^\s)>\]"'`]+/gi;
const urls = (md: string) =>
  md.replace(/&#(x[0-9a-f]+|\d+);/gi, (_, n: string) => String.fromCodePoint(Math.min(Number("0" + n), 0x10ffff))).match(URL_REMOTA) ?? [];

/** ¿`despues` contiene alguna dirección web que no estuviera en `antes`? */
export function urlNueva(antes: string, despues: string): boolean {
  const ya = new Set(urls(antes));
  return urls(despues).some((u) => !ya.has(u));
}
