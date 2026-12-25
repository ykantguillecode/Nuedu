import { test } from "node:test";
import assert from "node:assert/strict";
import { readProps } from "./frontmatter.ts";

test("asignatura, parcial y fuente", () => {
  const p = readProps('---\nasignatura: "Física: I"\nparcial: P1\nfuente: serif\n---\n');
  assert.deepEqual([p.asignatura, p.parcial, p.fuente], ["Física: I", "P1", "serif"]);
  assert.equal(readProps("sin frontmatter").asignatura, "");
});
