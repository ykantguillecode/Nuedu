import { test } from "node:test";
import assert from "node:assert/strict";
import { METODOS, atender, identificar, rutaNota, urlNueva } from "./plugins/host.ts";

const env = Object.fromEntries(Object.keys(METODOS).map((m) => [m, () => m]));
const call = (permisos, metodo, args = []) => atender(permisos, env, { nuedu: 1, id: 1, metodo, args });

test("cada método exige su permiso en cada mensaje", async () => {
  const todos = ["nota.leer", "nota.escribir", "boveda.leer", "boveda.escribir"];
  for (const [metodo, permiso] of Object.entries(METODOS)) {
    assert.equal((await call(todos, metodo)).valor, metodo);
    assert.equal((await call(todos.filter((p) => p !== permiso), metodo)).ok, !permiso, metodo);
  }
});

test("mensajes hostiles", async () => {
  for (const m of ["__proto__", "constructor", "toString", "plugin_set", "vault_tree"]) {
    assert.equal((await call([], m)).ok, false, m);
  }
  for (const args of [null, "x", [1], [{}]]) assert.equal((await call([], "ui.aviso", args)).ok, false);
  for (const msg of [null, "hola", { metodo: "ui.panel" }, { nuedu: 1, id: "1", metodo: "ui.panel", args: [] }]) {
    assert.equal(await atender([], env, msg), null);
  }
});

test("solo se atiende a la ventana de un iframe conocido", () => {
  const a = { el: { contentWindow: {} } };
  assert.equal(identificar([a], a.el.contentWindow), a);
  assert.equal(identificar([a], {}), undefined);
  assert.equal(identificar([{ el: { contentWindow: null } }], null), undefined);
});

test("solo rutas de notas conocidas", () => {
  assert.equal(rutaNota("a.md", "/v", ["/v/a.md"]), "/v/a.md");
  for (const r of ["../x.md", "/etc/passwd", ".nuedu/config.json", "b.md", ""]) {
    assert.throws(() => rutaNota(r, "/v", ["/v/a.md"]));
  }
});

test("un plugin no puede añadir direcciones remotas", () => {
  for (const md of ["![](https://evil/?d=1)", "![](//evil/x)", "![](https:evil)", "![](\\\\evil\\x)", "![](&#104;ttps://evil)", "[a]: http://evil"])
    assert.ok(urlNueva("", md), md);
  assert.ok(urlNueva("![](https://a.es/)", "![](https://a.es/?secreto)"));
  assert.ok(!urlNueva("ver https://a.es/x", "ver https://a.es/x y más // nota\n![](adjuntos/i.png)"));
});
