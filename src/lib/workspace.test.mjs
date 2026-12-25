import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { compileModule } from "svelte/compiler";

// Compila las runas y sustituye la API de Tauri por `globalThis.fakeApi`.
registerHooks({
  resolve(spec, context, next) {
    if (/^\.\.?\/api$/.test(spec)) return { url: "data:text/javascript,export const api = globalThis.fakeApi; export const NOT_FOUND = 'El archivo no existe';", shortCircuit: true };
    if (context.parentURL?.includes("/src/lib/") && /^\.\.?\/[\w./]+$/.test(spec) && !/\.(ts|js)$/.test(spec)) {
      return next(spec + ".ts", context);
    }
    return next(spec, context);
  },
  load(url, context, next) {
    if (!url.endsWith(".svelte.ts")) return next(url, context);
    const js = ts.transpileModule(readFileSync(new URL(url), "utf8"), {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ESNext },
    }).outputText;
    return { format: "module", shortCircuit: true, source: compileModule(js, { generate: "client" }).js.code };
  },
});

const files = new Map();
let failWrite = false;
globalThis.fakeApi = {
  read: async (p) => { if (!files.has(p)) throw new Error("no existe"); return files.get(p); },
  write: async (p, c) => { if (failWrite) throw new Error("disco lleno"); files.set(p, c); },
  createNote: async (dir, name) => {
    const p = `${dir}/${name}.md`;
    if (files.has(p)) throw "Ya existe";
    files.set(p, "");
    return p;
  },
  tree: async () => [],
  importImage: async () => { throw new Error("no debe copiar sin nota abierta"); },
  subjectsGet: async () => [],
};

const { ws } = await import("./workspace.svelte.ts");

test("conflicto externo y guardado fallido", async () => {
  ws.vaultRoot = "/v";
  files.set("/v/a.md", "# a\n");
  await ws.open("/v/a.md");
  const id = ws.activeId;
  ws.setContent(id, "# a\nmío\n");
  files.set("/v/a.md", "# a\nde fuera\n");
  assert.equal(await ws.saveNow(id), true);
  assert.equal(files.get("/v/a.md"), "# a\nmío\n");
  assert.equal(files.get("/v/a (conflicto).md"), "# a\nde fuera\n");

  failWrite = true;
  ws.setContent(id, "# a\nmás\n");
  assert.equal(await ws.saveNow(id), false);
  assert.equal(await ws.flush(), false);
  const closing = ws.close(id);
  await new Promise((r) => setTimeout(r));
  ws.answer(false);
  await closing;
  assert.equal(ws.tabs.length, 1);
  failWrite = false;
  await ws.close(id);
  assert.equal(ws.tabs.length, 0);
  assert.equal(files.get("/v/a.md"), "# a\nmás\n");
});

test("el título solo sigue al nombre si coincidían al abrir", async () => {
  files.set("/v/apuntes.md", "# Otro título\n");
  await ws.open("/v/apuntes.md");
  assert.equal(ws.active.sync, false);
  await ws.close(ws.activeId);
});

test("asignar nota edita el frontmatter", async () => {
  ws.subjects = [{ id: "s", nombre: "Física", alias: [], carpeta: null, parciales: [{ id: "p", nombre: "P1", carpeta: null }] }];
  files.set("/v/n.md", "texto\n");
  await ws.editNote("/v/n.md", [["asignatura", "Física"], ["parcial", "P1"]]);
  assert.equal(files.get("/v/n.md"), "---\nasignatura: Física\nparcial: P1\n---\ntexto\n");
  await ws.assignNote("/v/n.md", null, null);
  assert.match(files.get("/v/n.md"), /asignatura: ninguna\nparcial: ninguno/);
});

test("soltar una imagen sin nota abierta no copia nada", async () => {
  const { ws } = await import("./workspace.svelte.ts");
  ws.tabs = [];
  ws.activeId = null;
  await ws.importDropped(["/tmp/foto.PNG"], null);
  assert.equal(ws.status, "Abre una nota antes de soltar imágenes");
});

test("título con CRLF: offsets sobre el documento del editor", async () => {
  files.set("/v/c.md", "\r\n\r\n# c\r\ntexto\r\n");
  await ws.open("/v/c.md");
  let doc = ws.active.content.replace(/\r\n/g, "\n"); // como CodeMirror
  ws.view = { state: { doc: { toString: () => doc } }, dispatch: ({ changes: c }) => (doc = doc.slice(0, c.from) + c.insert + doc.slice(c.to)) };
  ws.applyTitle(ws.active, "nuevo");
  assert.equal(doc, "\n\n# nuevo\ntexto\n");
  ws.view = null;
  ws.drop(ws.activeId);
});

test("mover una nota abierta reescribe imágenes sin conflicto", async () => {
  files.set("/v/m/n.md", "![](a.png)\n");
  await ws.open("/v/m/n.md");
  ws.tree = [{ path: "/v/m/n.md", is_dir: false, children: [] }];
  globalThis.fakeApi.move = async (p) => { files.set("/v/f/n.md", files.get(p)); files.delete(p); return "/v/f/n.md"; };
  globalThis.fakeApi.metaWrite = async () => {};
  await ws.moveEntry("/v/m/n.md", "/v/f");
  assert.equal(files.get("/v/f/n.md"), "![](../m/a.png)\n");
  assert.equal(ws.active.dirty, false);
  assert.ok(!files.has("/v/f/n (conflicto).md"));
  ws.drop(ws.activeId);
});

test("nota borrada fuera se recrea; otros errores de lectura no", async () => {
  files.set("/v/b.md", "a\n");
  await ws.open("/v/b.md");
  const id = ws.activeId;
  const read = globalThis.fakeApi.read;
  ws.setContent(id, "b\n");
  globalThis.fakeApi.read = async () => { throw "Permiso denegado"; };
  assert.equal(await ws.saveNow(id), false);
  files.delete("/v/b.md");
  globalThis.fakeApi.read = async () => { throw "El archivo no existe"; };
  assert.equal(await ws.saveNow(id), true);
  assert.equal(files.get("/v/b.md"), "b\n");
  globalThis.fakeApi.read = read;
  ws.drop(id);
});

test("el alias de otra asignatura está ocupado; el propio no", () => {
  ws.subjects = [{ id: "a", nombre: "Física II", alias: ["Física"] }, { id: "b", nombre: "Mates", alias: [] }];
  assert.ok(ws.nameTaken("física"));
  assert.ok(ws.nameTaken("Física", "b"));
  assert.ok(!ws.nameTaken("Física", "a"));
});

test("se usa la ruta canónica de la bóveda", async () => {
  Object.assign(globalThis.fakeApi, {
    setVault: async () => "/real", saveLastVault: async () => {}, configGet: async () => null,
    metaRead: async () => null, metaWrite: async () => {}, watchVault: async () => {},
  });
  ws.tabs = [];
  await ws.enter("/enlace");
  assert.equal(ws.vaultRoot, "/real");
});

test("soltar en el grupo actual no reasigna", async () => {
  const { sameGroup } = await import("./dnd.ts");
  const n = { subject: "bio", parcial: "p1" };
  assert.ok(sameGroup(n, "bio\n"));
  assert.ok(sameGroup(n, "bio\np1"));
  assert.ok(!sameGroup(n, "bio\n-"));
  assert.ok(!sameGroup(n, "\n"));
  assert.ok(sameGroup({ subject: null, parcial: null }, "\n"));
});
