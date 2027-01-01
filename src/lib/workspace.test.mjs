import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// Sustituye la API de Tauri por `globalThis.fakeApi`.
registerHooks({
  resolve(spec, context, next) {
    if (/^\.\.?\/api$/.test(spec)) return { url: "data:text/javascript,export const api = globalThis.fakeApi; ", shortCircuit: true };
    return next(spec, context);
  },
});

const files = new Map();
let failWrite = false;
globalThis.fakeApi = {
  read: async (p) => { if (!files.has(p)) throw new Error("no existe"); return files.get(p); },
  write: async (p, c) => { if (failWrite) throw new Error("disco lleno"); files.set(p, c); },
  saveNote: async (p, expected, c) => {
    const disco = files.get(p);
    if (disco !== undefined && disco !== expected && disco !== c) return { estado: "conflicto", disco };
    await globalThis.fakeApi.write(p, c);
    return { estado: "ok" };
  },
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
const { i18n } = await import("./i18n.svelte.ts");
i18n.lang = "es"; // no depende del idioma de la máquina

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

test("nota borrada fuera se recrea; un guardado fallido se reintenta solo", async (ctx) => {
  files.set("/v/b.md", "a\n");
  await ws.open("/v/b.md");
  const id = ws.activeId;
  files.delete("/v/b.md");
  ctx.mock.timers.enable({ apis: ["setTimeout"] });
  failWrite = true;
  ws.setContent(id, "b\n");
  assert.equal(await ws.saveNow(id), false);
  failWrite = false;
  ctx.mock.timers.tick(5000);
  await ws.saveChains.get(id);
  assert.equal(files.get("/v/b.md"), "b\n");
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

test("persistencia: favoritos, título pendiente, CRLF y sesión relativa", async () => {
  const meta = new Map([["favorites.json", '["falta.md"]']]);
  Object.assign(globalThis.fakeApi, {
    metaRead: async (_, name) => meta.get(name) ?? null,
    metaWrite: async (_, name, content) => { meta.set(name, content); },
    rename: async (p, name) => { const np = `/v/${name}.md`; files.set(np, files.get(p)); files.delete(p); return np; },
  });
  ws.tabs = [];
  ws.vaultRoot = "/v";
  ws.tree = [];
  await ws.loadFavorites();
  await ws.handleFs([]);
  assert.deepEqual(ws.favorites, ["/v/falta.md"]);

  meta.set("favorites.json", "{roto");
  await ws.loadFavorites();
  ws.toggleFavorite("/v/otra.md");
  await ws.favoriteSave;
  assert.equal(meta.get("favorites.json"), "{roto");

  files.set("/v/viejo.md", "# viejo\r\ntexto\r\n");
  await ws.open("/v/viejo.md");
  ws.setContent(ws.activeId, "# nuevo\ntexto\n");
  assert.equal(await ws.flush(), true);
  assert.equal(files.get("/v/nuevo.md"), "# nuevo\r\ntexto\r\n");
  assert.equal(JSON.parse(ws.session()).active, "nuevo.md");
  await ws.close(ws.activeId);
});

test("sesión ilegible: se vigila la carpeta y no se pisa hasta que haya cambios", async () => {
  let watched = false;
  const written = [];
  Object.assign(globalThis.fakeApi, {
    saveLastVault: async () => { throw "sin permiso"; },
    watchVault: async () => { watched = true; },
    metaRead: async (_, name) => (name === "workspace.json" ? "{roto" : null),
    metaWrite: async (_, name) => { written.push(name); },
  });
  ws.tabs = [];
  await ws.enter("/v");
  written.length = 0; // `enter` guarda antes lo de la bóveda anterior
  await ws.flush();
  assert.ok(watched);
  assert.deepEqual(written, []);
  ws.sideWidth = 300;
  await ws.flush();
  assert.deepEqual(written, ["workspace.json"]);
});

test("no muestra una lectura anterior a un guardado", async () => {
  files.set("/v/l.md", "uno\n");
  await ws.open("/v/l.md");
  const id = ws.activeId;
  const read = globalThis.fakeApi.read;
  let slow = true;
  globalThis.fakeApi.read = async (p) => {
    const text = files.get(p);
    if (slow) {
      slow = false;
      ws.setContent(id, "dos\n");
      await ws.saveNow(id);
    }
    return text;
  };
  await ws.handleFs(["/v/l.md"]);
  assert.equal(ws.active.content, "dos\n");
  globalThis.fakeApi.read = read;
  ws.drop(id);
});

test("el nombre se corta por caracteres y a 200 bytes", async () => {
  const { sanitizeName } = await import("./workspace/util.ts");
  assert.equal(sanitizeName("a".repeat(119) + "🧬b"), "a".repeat(119) + "🧬");
  assert.equal(sanitizeName("🧬".repeat(80)), "🧬".repeat(50));
});

test("los diálogos se encolan sin pisarse", async () => {
  const first = ws.confirm("uno");
  const second = ws.ask("dos");
  assert.equal(ws.dialog.label, "uno");
  ws.answer(true);
  assert.equal(ws.dialog.label, "dos");
  ws.answer("x");
  assert.deepEqual([await first, await second, ws.dialog], [true, "x", null]);
});

test("las vistas virtuales no se persisten", () => {
  ws.openView("repaso", "repaso:boveda", "Repaso");
  const s = JSON.parse(ws.session());
  assert.deepEqual([s.tabs.filter((t) => t.kind === "repaso"), s.active], [[], null]);
  ws.drop(ws.activeId);
});

test("filesOf da los archivos de una asignatura, sin notas ni carpetas", () => {
  const file = (name, subject, parcial = null) => ({ path: `/v/${name}`, name, is_dir: false, children: [], subject, parcial });
  ws.tree = [
    { ...file("Bio", "bio"), is_dir: true, children: [file("a.pdf", "bio", "p1"), file("nota.md", "bio", "p1"), file("b.png", "bio")] },
    file("suelto.mp4", null),
  ];
  const names = (...args) => ws.filesOf(...args).map((n) => n.name);
  assert.deepEqual(names("bio"), ["a.pdf", "b.png"]);
  assert.deepEqual(names("bio", "p1"), ["a.pdf"]);
  assert.deepEqual(names("bio", null), ["b.png"]);
  assert.deepEqual(names(null), ["suelto.mp4"]);
});
