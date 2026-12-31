import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(spec, context, next) {
    if (/^\.\.?\/api$/.test(spec)) return { url: "data:text/javascript,export const api = globalThis.fakeApi; ", shortCircuit: true };
    return next(spec, context);
  },
});

const files = new Map();
globalThis.fakeApi = {
  searchVault: async (q) => [...files].filter(([, c]) => c.toLowerCase().includes(q.toLowerCase())).map(([path]) => ({ path })),
  read: async (p) => files.get(p),
};

const { notaArticulo, buscarArticulo } = await import("./features/articulos.ts");
const { readProps } = await import("./frontmatter.ts");
const { setLang } = await import("./i18n.svelte.ts");
setLang("es"); // la CI corre en inglés

const a = {
  titulo: "Gene <img src=x> study", autores: ["Ana Pérez", "Bo Li, Jr."], revista: "PloS: one", anio: 2007,
  doi: "10.1/AbC", pmid: "123", resumen: "![x](http://e) p < 0.05", url: "https://doi.org/10.1/AbC",
};

test("la nota lleva frontmatter, cita y resumen sin HTML ni imágenes", () => {
  const md = notaArticulo(a, "Genética");
  assert.ok(md.startsWith("---\ntipo: articulo\nasignatura: Genética\ndoi: 10.1/AbC\npmid: 123\n"));
  assert.ok(md.includes('autores: [Ana Pérez, "Bo Li, Jr."]\nrevista: "PloS: one"\nanio: 2007\n'));
  assert.equal(readProps(md).asignatura, "Genética");
  assert.ok(md.includes("# Gene &lt;img src=x> study\n\nAna Pérez, Bo Li, Jr. (2007). *PloS: one*. https://"));
  assert.ok(md.includes("## Resumen\n\n!\\[x]\\(http://e) p < 0.05\n\n## Mis notas\n\n"));
});

test("sin datos opcionales no quedan claves ni secciones vacías", () => {
  const md = notaArticulo({ ...a, autores: [], revista: "", anio: null, pmid: null, resumen: null });
  assert.ok(!/asignatura|pmid|autores|revista|anio/.test(md));
  assert.ok(md.includes("## Resumen\n\n## Mis notas"));
});

test("encuentra la nota que ya tiene el DOI o el PMID", async () => {
  files.set("cita.md", "Ver 10.1/abc y pmid: 123");
  files.set("otro.md", "---\ndoi: 10.1/abcd\npmid: 1234\n---\n");
  assert.equal(await buscarArticulo(a), null);
  files.set("por-pmid.md", "---\npmid: 123\n---\n");
  assert.equal(await buscarArticulo(a), "por-pmid.md");
  files.set("por-doi.md", '---\ndoi: "10.1/abc"\n---\n');
  assert.equal(await buscarArticulo(a), "por-doi.md");
});

test("una barra invertida no reactiva el HTML ajeno", async () => {
  const { inerte } = await import("./features/articulos.ts");
  assert.ok(!inerte('\\<img src="http://e/x">').includes("<"));
});
