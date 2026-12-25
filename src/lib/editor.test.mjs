import { test } from "node:test";
import assert from "node:assert/strict";
import { findMath } from "./mathPreview.ts";
import { editTable } from "./tableModel.ts";

test("fórmulas en línea y en bloque, sin código ni escapes", () => {
  const md = "a $x^2$ b \\$no$\n$$\ny=1\n$$\n$$\n\nluego $z$";
  const found = findMath(md.split("\n"));
  assert.deepEqual(found.map((f) => [f.tex, f.display]), [["x^2", false], ["y=1", true], ["z", false]]);
  assert.equal(md.slice(found[1].from, found[1].to), "$$\ny=1\n$$");
  assert.equal(findMath(["`$a$`"], 0, () => true).length, 0);
});

test("edición de tablas", () => {
  const t = ["| a | b |", "|---|---|", "| 1 | 2 |"];
  assert.deepEqual(editTable(t, 1, 1, null, "x|y"), [t[0], t[1], "| 1 | x\\|y |"]);
  assert.deepEqual(editTable(t, 1, 0, null, "1"), t);
  const img = "| ![f\\|300](a.png) | 2 |";
  for (const typed of ["![f|300](a.png)", "![f\\|300](a.png)"]) assert.equal(editTable(t, 1, 0, null, typed)[2], img);
  assert.deepEqual(editTable([t[0], t[1], img], 1, 0, "row")[2], img);
  assert.deepEqual(editTable(t, 1, 0, "delRow"), ["| a | b |", "| --- | --- |"]);
  assert.deepEqual(editTable(t, 0, 0, "delRow").length, 3);
  assert.deepEqual(editTable(t, 0, 0, "delCol"), ["| b |", "| --- |", "| 2 |"]);
  assert.equal(editTable(t, 0, 1, "center")[1], "| --- | :---: |");
  assert.equal(editTable(editTable(t, 0, 1, "right"), 0, 1, "right")[1], "| --- | --- |");
  assert.equal(editTable(t, 1, 0, "row", "9")[3], "|  |  |");
});
