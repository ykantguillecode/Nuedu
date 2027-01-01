import { tick } from "svelte";
import type { Node } from "../api";
import { splitFm } from "../frontmatter";
import type { Tab } from "../workspace.svelte";
export const lastSeg = (p: string) => p.split("/").pop() ?? p;
export const stem = (p: string) => lastSeg(p).replace(/\.md$/, "");
export const HOME = "asignatura:";
export const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
export const H1 = /^#[ \t]+(.+?)[ \t]*#*[ \t]*$/;

export function titleOf(md: string): string | null {
  const body = md.slice(splitFm(md).bodyStart);
  for (const line of body.split("\n", 12)) {
    const l = line.trim();
    if (!l) continue;
    const m = H1.exec(l);
    return m ? m[1].trim() : null;
  }
  return null;
}

/** Corta por caracteres (no parte emojis) y a 200 bytes (el límite usual de nombre es 255). */
function clip(s: string): string {
  let out = "", bytes = 0;
  for (const c of [...s].slice(0, 120)) {
    bytes += new TextEncoder().encode(c).length;
    if (bytes > 200) break;
    out += c;
  }
  return out;
}

export function sanitizeName(s: string): string {
  return clip(s
    .replace(/[\\/:*?"<>|`~]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+/, ""))
    .replace(/[. ]+$/, "");
}

export const titleMatches = (md: string, path: string) => {
  const title = titleOf(md);
  return !!title && sanitizeName(title) === stem(path);
};

export const eolOf = (md: string) => (md.includes("\r\n") ? "\r\n" : "\n");
/** Texto de la pestaña con los fines de línea de su fichero. */
export const toDisk = (tab: Tab, text = tab.content) => (tab.eol === "\r\n" ? text.replace(/\r?\n/g, "\r\n") : text);

export const noteTab = (id: number, path: string, content: string): Tab =>
  ({ id, path, name: stem(path), content, dirty: false, kind: "note", saved: content, eol: eolOf(content), sync: titleMatches(content, path) });

export function replaceTitle(md: string, name: string) {
  const base = splitFm(md).bodyStart;
  let off = base;
  for (const line of md.slice(base).split("\n")) {
    if (line.trim()) {
      if (!H1.test(line.trim())) return null;
      const text = `# ${name}`;
      return {
        from: off,
        to: off + line.replace(/\r$/, "").length,
        text,
        newDoc: md.slice(0, off) + text + md.slice(off + line.replace(/\r$/, "").length),
      };
    }
    off += line.length + 1;
  }
  return null;
}

export function findNode(nodes: Node[], path: string): Node | null {
  for (const n of nodes) {
    if (n.path === path) return n;
    if (n.is_dir) {
      const f = findNode(n.children, path);
      if (f) return f;
    }
  }
  return null;
}
export const collectNotes = (n: Node): Node[] => (n.is_dir ? n.children.flatMap(collectNotes) : [n]);
export const countNotes = (n: Node) => collectNotes(n).length;

/** Confirma lo que se esté editando (celda de tabla, campo de ficha) disparando su blur/change. */
export async function commitEdits() {
  (document.activeElement as HTMLElement | null)?.blur();
  await tick();
  await new Promise((r) => setTimeout(r));
}
