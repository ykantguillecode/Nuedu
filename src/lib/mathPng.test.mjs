import { test } from "node:test";
import assert from "node:assert/strict";
import { Marked } from "marked";
import { mathMarked } from "./mathPng.ts";

const find = (src) => {
  const md = new Marked(mathMarked);
  const found = [];
  md.walkTokens(md.lexer(src), (t) => { if (t.type.startsWith("math")) found.push([t.type, t.tex]); });
  return found;
};

test("fórmulas en línea y de bloque", () => {
  assert.deepEqual(find("Sea $x_1$ y |a|\n$$\n\\frac{1}{2}\n$$\nfin"), [["math", "x_1"], ["mathBlock", "\\frac{1}{2}"]]);
  assert.deepEqual(find("| a |\n|---|\n| $y$ |"), [["math", "y"]]);
  assert.deepEqual(find("cuesta $5 y $ 10, \\$no$, `$x$`"), []);
});
