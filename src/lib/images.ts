import { convertFileSrc } from "@tauri-apps/api/core";
import { markdownLanguage } from "@codemirror/lang-markdown";
import { splitFm } from "./frontmatter";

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

/** Ruta relativa, codificada para Markdown, desde la nota `notePath` hasta `target`. */
export function relativeSrc(notePath: string, target: string): string {
  const dir = notePath.split(/[\\/]/).slice(0, -1);
  const parts = target.split(/[\\/]/);
  let same = 0;
  while (same < dir.length && same < parts.length - 1 && dir[same] === parts[same]) same++;
  const rel = [...dir.slice(same).map(() => ".."), ...parts.slice(same)].join("/");
  return rel.replace(/[%\s()<>#?|]/g, (c) => "%" + c.charCodeAt(0).toString(16).padStart(2, "0").toUpperCase());
}

/**
 * Cambios que mantienen las imágenes y los enlaces relativos al pasar la nota de `from` a `to`.
 * `movedFrom` -> `movedTo` es lo que se movió (la nota o su carpeta): lo de dentro va con ella.
 */
export function rebaseLinks(md: string, from: string, to: string, movedFrom = from, movedTo = to) {
  const start = splitFm(md).bodyStart;
  // Un \r impide cerrar los bloques de código; el espacio conserva los offsets.
  const body = md.slice(start).replace(/\r/g, " ");
  const changes: { from: number; to: number; insert: string }[] = [];
  markdownLanguage.parser.parse(body).iterate({
    enter(node) {
      if (node.name !== "URL") return;
      const parent = node.node.parent?.name;
      if (parent !== "Image" && parent !== "Link" && parent !== "LinkReference") return;
      let src = body.slice(node.from, node.to).replace(/^<|>$/g, "");
      // El `#ancla` de un enlace se conserva tal cual.
      const hash = parent !== "Image" && src.includes("#") ? src.slice(src.indexOf("#")) : "";
      src = src.slice(0, src.length - hash.length);
      if (!src || /^([\\/]|[a-z]:)/i.test(src)) return;
      let target = resolveImagePath(src, from);
      if (target === null) return;
      if (target === movedFrom || target.startsWith(movedFrom + "/")) target = movedTo + target.slice(movedFrom.length);
      if (target === resolveImagePath(src, to)) return;
      changes.push({ from: start + node.from, to: start + node.to, insert: relativeSrc(to, target) + hash });
    },
  });
  return changes;
}
