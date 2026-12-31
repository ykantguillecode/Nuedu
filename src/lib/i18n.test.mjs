import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { en, i18n, modules, t, tError } from "./i18n.svelte.ts";
import { GROUPS } from "./emojis.ts";

const root = new URL("../../", import.meta.url);
const files = (dir, ext) => readdirSync(new URL(dir, root), { recursive: true })
  .filter((f) => ext.test(f) && !f.includes(".test.") && !f.includes("target"))
  .map((f) => [dir + f, readFileSync(new URL(dir + f, root), "utf8")]);
const placeholders = (s) => [...s.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort();

test("cada texto de la interfaz tiene traducción", () => {
  const keys = new Set();
  for (const [name, code] of files("src/", /\.(ts|svelte)$/)) {
    for (const m of code.matchAll(/\b(?:t|tr)\(\s*("(?:[^"\\\n]|\\.)*")/g)) keys.add(JSON.parse(m[1]));
    assert.ok(!/\b(?:t|tr)\(\s*`/.test(code), `${name}: t() con plantilla; usa {parámetros}`);
  }
  assert.ok(keys.size > 250);
  for (const g of GROUPS) keys.add(g.name);
  assert.deepEqual([...keys].filter((k) => !(k in en)), []);
});

test("los errores de Rust tienen traducción", () => {
  const missing = [];
  for (const dir of ["crates/", "src-tauri/src/"]) {
    for (const [, code] of files(dir, /\.rs$/)) {
      const src = code.split("#[cfg(test)]")[0];
      for (const m of src.matchAll(/(?:Err\(|ok_or(?:_else)?\((?:\|\| )?|AlreadyExists => |relocate\(src, dst, )"([^"{\n]+)"/g)) {
        if (!(m[1] in en)) missing.push(m[1]);
      }
    }
  }
  assert.deepEqual(missing, []);
});

test("mismos parámetros en los dos idiomas y errores con partes variables", () => {
  for (const [es, value] of Object.entries(en)) assert.deepEqual(placeholders(value), placeholders(es), es);
  i18n.lang = "en";
  assert.equal(t("Nueva nota en {nombre}", { nombre: "Bio" }), "New note in Bio");
  assert.equal(tError("config.json no válido: EOF"), "Invalid config.json: EOF");
  assert.equal(tError(new Error("No se pudo guardar a.md: lleno")), "Could not save a.md: lleno");
  i18n.lang = "es";
  assert.equal(tError("Ya existe"), "Ya existe");
});

test("los módulos no repiten claves con otra traducción", () => {
  const seen = new Map(), clash = [];
  for (const [es, value] of modules.flatMap(Object.entries)) {
    if (seen.has(es) && seen.get(es) !== value) clash.push(es);
    seen.set(es, value);
  }
  assert.deepEqual(clash, []);
});
