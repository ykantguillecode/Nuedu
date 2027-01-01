// Qué es cada archivo, por su extensión.
export type FileKind = "note" | "pdf" | "image" | "video" | "audio" | "tex" | "other";

const KINDS: [FileKind, RegExp][] = [
  ["note", /\.md$/i],
  ["pdf", /\.pdf$/i],
  ["tex", /\.tex$/i],
  ["image", /\.(png|jpe?g|gif|webp|svg|bmp|avif)$/i],
  // Las mismas que sirve `media.rs`.
  ["video", /\.(mp4|m4v|webm|ogv|mov|mkv)$/i],
  ["audio", /\.(mp3|m4a|aac|ogg|oga|opus|wav|flac|weba)$/i],
];

export const kindOf = (path: string): FileKind => KINDS.find(([, re]) => re.test(path))?.[0] ?? "other";
export const isNote = (path: string) => kindOf(path) === "note";

/** Qué pinta `![](src)`. Una URL remota cuenta como imagen salvo que su extensión diga vídeo, audio o PDF. */
export function embedKind(src: string): FileKind {
  const kind = kindOf(src.split(/[?#]/)[0]);
  const remote = /^[a-z][a-z0-9+.-]+:/i.test(src);
  return remote && kind !== "video" && kind !== "audio" && kind !== "pdf" ? "image" : kind;
}

/** Nombre legible del archivo al que apunta `src`. */
export function srcName(src: string): string {
  const name = src.split(/[?#]/)[0].split("/").pop()!;
  try { return decodeURIComponent(name); } catch { return name; }
}

/** Número de `#t=` (segundo) o `#page=` (página). */
export function anchor(src: string, key: "t" | "page"): number | undefined {
  const m = new RegExp(`[#&]${key}=(\\d+(\\.\\d+)?)`).exec(src);
  return m ? Number(m[1]) : undefined;
}

// La misma lista que en `cmd/archivos.rs`, que es quien lo impide: aquí solo se oculta el botón.
export const isExecutable = (path: string) =>
  /\.(exe|bat|cmd|com|ps1|psm1|vbs|vbe|js|jse|wsf|msi|msc|lnk|scr|pif|cpl|hta|reg|jar|desktop|sh|run|bin|app|appimage|command|py|pyw|url|scf|ws|wsh|msp|application|appref-ms|chm|terminal|tool|workflow|pkg)$/i.test(path);

export const ICONS = { note: "note", pdf: "pdf", image: "image", video: "monitor", audio: "file", tex: "sigma", other: "file" } as const;

/** Segundos como `m:ss` u `h:mm:ss`. */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const two = (n: number) => String(n).padStart(2, "0");
  const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
  return `${h ? `${h}:${two(m)}` : two(m)}:${two(s % 60)}`;
}
