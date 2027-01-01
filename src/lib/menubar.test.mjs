import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// Los iconos son componentes: aquí no se dibujan.
registerHooks({
  resolve(spec, context, next) {
    if (/\/[A-Z]\w*\.svelte$/.test(spec)) return { url: "data:text/javascript,export default null; export const PATHS = {};", shortCircuit: true };
    return next(spec, context);
  },
});

const { barra } = await import("./menubar.ts");
const { ws } = await import("./workspace.svelte.ts");
const { i18n } = await import("./i18n.svelte.ts");
i18n.lang = "es";

const todo = () => barra().flatMap((m) => m.items()).filter((i) => !i.separator);
const labels = () => todo().map((i) => i.label);

test("barra de menús: etiquetas, atajos sin repetir y funciones apagadas", () => {
  globalThis.document = { activeElement: null, body: null };
  ws.vaultRoot = "/v";
  assert.ok(todo().every((i) => i.label && i.action));
  const hints = todo().map((i) => i.hint).filter(Boolean);
  assert.deepEqual(hints.filter((h, i) => hints.indexOf(h) !== i), []);
  assert.ok(labels().includes("Repasar tarjetas de la nota") && labels().includes("Nueva asignatura"));

  ws.config = { funciones: { asignaturas: false, repaso: false, esquema: false, importarPdf: false } };
  assert.deepEqual(labels().filter((l) => /Repasar|examen|asignatura|Esquema|esquema|Importar|Asignaturas/.test(l)), []);
});
