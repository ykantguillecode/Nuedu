import { test } from "node:test";
import assert from "node:assert/strict";
import { clock, isExecutable, kindOf } from "./fileKinds.ts";
import { relativeSrc } from "./images.ts";

test("tipos de archivo, ejecutables y marcas de tiempo", () => {
  assert.deepEqual(["a.MD", "b.pdf", "c.JPeG", "d.mkv", "e.opus", "f.docx", "pdf", "g.TeX"].map(kindOf),
    ["note", "pdf", "image", "video", "audio", "other", "other", "tex"]);
  assert.ok(isExecutable("x.AppImage") && isExecutable("x.sh") && !isExecutable("x.json"));
  assert.deepEqual([clock(5.9), clock(75), clock(3725)], ["00:05", "01:15", "1:02:05"]);
});

test("enlace relativo de la nota a un archivo", () => {
  assert.equal(relativeSrc("/v/Bio/n.md", "/v/Bio/adjuntos/clase 1.mp4"), "adjuntos/clase%201.mp4");
  assert.equal(relativeSrc("/v/Bio/P1/n.md", "/v/audio (a).mp3"), "../../audio%20%28a%29.mp3");
});
