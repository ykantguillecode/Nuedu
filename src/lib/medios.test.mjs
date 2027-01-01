import { test } from "node:test";
import assert from "node:assert/strict";
import { anchor, embedKind, srcName } from "./fileKinds.ts";
import { parseAlt, renderHtml } from "./exportHtml.ts";
import { blocks, md } from "./pdfBlocks.ts";

test("qué widget toca, ancho y anclas", () => {
  assert.deepEqual(["a.mp4#t=3", "b.opus", "c.pdf#page=2", "d.svg", "e.docx", "https://e.org/foto", "https://e.org/v.mp4"].map(embedKind),
    ["video", "audio", "pdf", "image", "other", "image", "video"]);
  assert.deepEqual(parseAlt("clase|300"), { alt: "clase", width: 300 });
  assert.deepEqual([anchor("c.pdf#page=12", "page"), anchor("a.mp4#t=1.5", "t"), anchor("c.pdf", "page")], [12, 1.5, undefined]);
  assert.equal(srcName("adjuntos/clase%201.mp4#t=3"), "clase 1.mp4");
});

test("exportar: un medio es un enlace, no una imagen", async (ctx) => {
  ctx.mock.method(globalThis, "fetch", async (url) => {
    assert.ok(url.startsWith("/fonts/"), `no debe leer ${url}`);
    return new Response("");
  });
  const note = "![](adjuntos/x.mp4) ![apuntes](t.pdf#page=2)\n";
  const html = await renderHtml(note, "/v/n.md");
  assert.ok(!html.includes("<img"));
  assert.ok(html.includes('<a href="adjuntos/x.mp4">x.mp4</a>') && html.includes('<a href="t.pdf#page=2">apuntes</a>'));
  const pdf = JSON.stringify(blocks(md.lexer(note), { cols: null, slots: [] }));
  assert.ok(pdf.includes('"link":"adjuntos/x.mp4"') && pdf.includes('"text":"apuntes"'));
});
