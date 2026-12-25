import { convertFileSrc } from "@tauri-apps/api/core";

/** Ruta absoluta de `src` relativa a la carpeta de la nota; null si `src` ya es una URL. */
export function resolveImagePath(src: string, notePath: string): string | null {
  // Esquema de 2+ letras: "C:\..." es una ruta de Windows, no una URL
  if (/^[a-z][a-z0-9+.-]+:/i.test(src) || src.startsWith("//")) return null;
  let path = src;
  try { path = decodeURIComponent(src); } catch { /* "%" suelto: se usa tal cual */ }
  const sep = notePath.includes("\\") ? "\\" : "/";
  const absolute = /^([\\/]|[a-z]:)/i.test(path);
  const parts = absolute ? [] : notePath.split(/[\\/]/).slice(0, -1);
  path.split(/[\\/]/).forEach((p, i) => {
    if (p === "..") { if (parts.length > 1) parts.pop(); }
    else if (p !== "." && (p !== "" || (i === 0 && absolute))) parts.push(p);
  });
  return parts.join(sep);
}

export function imageUrl(src: string, notePath: string): string {
  const path = resolveImagePath(src, notePath);
  return path === null ? src : convertFileSrc(path);
}
