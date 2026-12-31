import { api } from "../api";
import type { Articulo } from "../api/articulos";
import { editFm, splitFm } from "../frontmatter";
import { t } from "../i18n.svelte";
import { ws } from "../workspace.svelte";

/** Abre `PaperModal`. */
export function guardarArticulo(dir?: string) {
  ws.paper = { dir: dir ?? null };
}

// El texto viene de fuera: sin HTML, imágenes ni enlaces al exportar la nota.
export const inerte = (s: string) => s.replace(/<(?=[A-Za-z/!?])/g, "&lt;").replace(/!\[/g, "!\\[").replace(/\]\(/g, "]\\(");

/** La nota completa: frontmatter, cita, resumen y hueco para apuntes. */
export function notaArticulo(a: Articulo, asignatura = ""): string {
  const anio = a.anio === null ? "" : String(a.anio);
  const props: [string, string | string[]][] = [
    ["tipo", "articulo"], ["asignatura", asignatura], ["doi", a.doi ?? ""], ["pmid", a.pmid ?? ""],
    ["autores", a.autores], ["revista", a.revista], ["anio", anio], ["url", a.url],
  ];
  let md = "";
  for (const [key, value] of props) {
    const change = editFm(md, key, value);
    if (change) md = change.insert + md.slice(change.to);
  }
  const autores = a.autores.length ? `${a.autores.join(", ")}${anio && ` (${anio})`}.` : anio && `(${anio}).`;
  const cita = [autores, a.revista && `*${a.revista}*.`, a.url].filter(Boolean).join(" ");
  return `${md}\n# ${inerte(a.titulo)}\n\n${inerte(cita)}\n\n## ${t("Resumen")}\n\n${inerte(a.resumen ?? "")}`.trimEnd()
    + `\n\n## ${t("Mis notas")}\n\n`;
}

/** Ruta de la nota que ya tiene ese DOI o PMID en su frontmatter. */
export async function buscarArticulo(a: Articulo): Promise<string | null> {
  for (const [key, id] of [["doi", a.doi], ["pmid", a.pmid]]) {
    if (!id) continue;
    // La búsqueda solo preselecciona; se confirma en el frontmatter.
    for (const r of await api.searchVault(key === "doi" ? id : `pmid: ${id}`)) {
      const lines = splitFm(await api.read(r.path).catch(() => "")).lines ?? [];
      const value = lines.find((l) => l.startsWith(`${key}:`))?.slice(key!.length + 1).trim().replace(/^["']|["']$/g, "");
      if (value?.toLowerCase() === id.toLowerCase()) return r.path;
    }
  }
  return null;
}
