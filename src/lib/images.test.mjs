import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveImagePath as r } from "./images.ts";

test("rutas relativas a la nota", () => {
  assert.equal(r("adjuntos/a%20b.png", "/v/mates/n.md"), "/v/mates/adjuntos/a b.png");
  assert.equal(r("../img/./x.png", "/v/mates/n.md"), "/v/img/x.png");
  assert.equal(r("/abs/x.png", "/v/n.md"), "/abs/x.png");
  assert.equal(r("img/100%.png", "C:\\v\\n.md"), "C:\\v\\img\\100%.png");
  assert.equal(r("https://e.org/x.png", "/v/n.md"), null);
  assert.equal(r("data:image/png;base64,AA", "/v/n.md"), null);
});
