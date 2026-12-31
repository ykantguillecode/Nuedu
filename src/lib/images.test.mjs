import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve: (spec, context, next) => next(spec === "./frontmatter" ? "./frontmatter.ts" : spec, context),
});
const { resolveImagePath: r, rebaseLinks } = await import("./images.ts");

test("rutas relativas a la nota", () => {
  assert.equal(r("adjuntos/a%20b.png", "/v/mates/n.md"), "/v/mates/adjuntos/a b.png");
  assert.equal(r("../img/./x.png", "/v/mates/n.md"), "/v/img/x.png");
  assert.equal(r("/abs/x.png", "/v/n.md"), "/abs/x.png");
  assert.equal(r("img/100%.png", "C:\\v\\n.md"), "C:\\v\\img\\100%.png");
  assert.equal(r("https://e.org/x.png", "/v/n.md"), null);
  assert.equal(r("data:image/png;base64,AA", "/v/n.md"), null);
});

test("mover una nota reescribe sus imágenes relativas", () => {
  const md = [
    "---", "icono: x", "---",
    "![a\\|300](adjuntos/a%20b.png) y ![](<adjuntos/c d.png>)",
    "| ![t\\|30](adjuntos/t.png) |", "|---|",
    "![w](https://e.org/x.png) ![abs](/abs/x.png) [enlace](otra.md) `![](adjuntos/no.png)`",
    "```", "![](adjuntos/no.png)", "```",
    "![fin](../v.png)",
  ].join("\r\n");
  const out = rebaseLinks(md, "/v/mates/n.md", "/v/fisica/p1/n.md")
    .reduceRight((s, c) => s.slice(0, c.from) + c.insert + s.slice(c.to), md);
  assert.equal(out, md
    .replace("adjuntos/a%20b.png", "../../mates/adjuntos/a%20b.png")
    .replace("<adjuntos/c d.png>", "../../mates/adjuntos/c%20d.png")
    .replace("adjuntos/t.png", "../../mates/adjuntos/t.png")
    .replace("otra.md", "../../mates/otra.md")
    .replace("../v.png", "../../v.png"));
  assert.deepEqual(rebaseLinks(md, "/v/mates/n.md", "/v/mates/m.md"), []);
});

test("enlaces: anclas, URL y lo que se mueve junto a la nota", () => {
  const md = "[a](#x) [b](https://e.org/y.md) [c](otra.md#sec) [d](../fuera.md) ![](adj/i.png) [yo](n.md)";
  const apply = (changes) => changes.reduceRight((s, c) => s.slice(0, c.from) + c.insert + s.slice(c.to), md);
  assert.equal(apply(rebaseLinks(md, "/v/a/n.md", "/v/x/a/n.md", "/v/a", "/v/x/a")), md.replace("../fuera.md", "../../fuera.md"));
  assert.equal(apply(rebaseLinks(md, "/v/a/n.md", "/v/b/n.md")), md.replace("otra.md", "../a/otra.md").replace("adj/", "../a/adj/"));
});
