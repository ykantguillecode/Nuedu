import { test } from "node:test";
import assert from "node:assert/strict";
import { readProps } from "./frontmatter.ts";

test("asignatura, parcial y fuente", () => {
  const p = readProps('---\nasignatura: "Física: I"\nparcial: P1\nfuente: serif\n---\n');
  assert.deepEqual([p.asignatura, p.parcial, p.fuente], ["Física: I", "P1", "serif"]);
  assert.equal(readProps("sin frontmatter").asignatura, "");
});

test("BOM y CRLF se conservan", async () => {
  const { editFm, readProps } = await import("./frontmatter.ts");
  const md = "\uFEFF--- \r\nicono: a\r\n---\r\ncuerpo";
  assert.equal(readProps(md).icono, "a");
  const e = editFm(md, "icono", "b");
  assert.equal(e.insert + md.slice(e.to), "\uFEFF---\r\nicono: b\r\n---\r\ncuerpo");
});
