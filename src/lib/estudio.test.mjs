import { test } from "node:test";
import assert from "node:assert/strict";
import { hoy, html, reloj } from "./features/estudio.ts";

test("el texto de las notas se escapa antes de pintarlo", () => {
  assert.equal(html('<img src=x onerror=1> **<b>** `<i>` "&'), "&#60;img src=x onerror=1&#62; <strong>&#60;b&#62;</strong> <code>&#60;i&#62;</code> &#34;&#38;");
  assert.match(html("masa $E=mc^2$."), /^masa <span class="katex">.*\.$/s);
  assert.doesNotMatch(html("$\\href{javascript:alert(1)}{x}$"), /href=/);
});

test("día local y reloj", () => {
  assert.equal(hoy(new Date(1970, 0, 2, 0, 30)), 1);
  assert.equal(hoy(new Date(1970, 0, 2, 23, 30)), 1);
  assert.equal(reloj(605), "10:05");
});
