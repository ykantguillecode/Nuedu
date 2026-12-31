import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(spec, context, next) {
    if (/^\.\.?\/api$/.test(spec)) return { url: "data:text/javascript,export const api = globalThis.fakeApi; ", shortCircuit: true };
    return next(spec, context);
  },
});
globalThis.fakeApi = {};

const { atender } = await import("./features/escritorio.ts");
const { ws } = await import("./workspace.svelte.ts");

test("un enlace pide confirmación y solo abre archivos de la bóveda", async () => {
  const opened = [], added = [];
  let accept = false;
  Object.assign(ws, {
    vaultRoot: "/v",
    confirm: async () => accept,
    refresh: async () => {},
    open: async (p) => opened.push(p),
    addFiles: async (p) => added.push(...p),
  });
  ws.tree = [{ path: "/v/a.md", is_dir: false, children: [] }];

  await atender({ tipo: "Abrir", ruta: "a.md" });
  await atender({ tipo: "GuardarArchivos", rutas: ["/etc/x"] });
  await atender({ tipo: "Abrir", ruta: "/fuera/b.md" });
  assert.deepEqual([opened, added], [[], []]);

  accept = true;
  await atender({ tipo: "Abrir", ruta: "no-esta.md" });
  await atender({ tipo: "Abrir", ruta: "a.md" });
  await atender({ tipo: "Abrir", ruta: "/fuera/b.md" });
  assert.deepEqual([opened, added], [["/v/a.md"], ["/fuera/b.md"]]);
});

test("el texto ajeno se desactiva y no se guarda sin pasar por la ventana", async () => {
  await atender({ tipo: "GuardarTexto", texto: "<img src=x onerror=a()> ![](http://x)", titulo: "T", fuente: "" });
  assert.equal(ws.capture.texto, "&lt;img src=x onerror=a()> !\\[]\\(http://x)");
});
