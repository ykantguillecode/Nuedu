import { test } from "node:test";
import assert from "node:assert/strict";
import { findNodes, foldTo, layout, parseOutline } from "./outline.ts";
import { outlineSvg } from "./outlineSvg.ts";

const measure = (s) => s.length * 7;
const md = `---
asignatura: Bio
---
# Célula

Intro larga. Segunda frase.

## Núcleo
- **ADN**: material genético
    - cromatina
- membrana
**Gen**: unidad de herencia. Más texto.

$$
E = mc^2
$$

| Orgánulo | Función |
|---|---|
| a | b |

![Corte de una célula](adjuntos/c.png)

\`\`\`
# no es título
\`\`\`
### Nucleolo
## Citoplasma
`;
const tree = (n) => [n.text, ...n.children.map(tree)];
const boxes = (l) => l.items.map((i) => [i.n.key, i.x, i.y, i.w, i.h]);

test("nivel 1: solo títulos, con las mismas claves y medidas de siempre", () => {
  const root = parseOutline(md, "x");
  assert.deepEqual(tree(root), ["Célula", ["Núcleo", ["Nucleolo"]], ["Citoplasma"]]);
  assert.equal(root.pos, md.indexOf("# Célula"));
  assert.deepEqual(boxes(layout(root, new Set(), measure)), [
    ["root", 0, 23, 120, 46],
    ["root/0:Núcleo", 184, 6, 72, 34],
    ["root/0:Núcleo/0:Nucleolo", 346, 6, 84, 34],
    ["root/1:Citoplasma", 184, 52, 98, 34],
  ]);
});

test("nivel 2: puntos de primer nivel y términos, sin cambiar las claves de los títulos", () => {
  const root = parseOutline(md, "x", 2);
  assert.deepEqual(tree(root), [
    "Célula",
    ["Núcleo", ["ADN: material genético"], ["membrana"], ["Gen: unidad de herencia."], ["Nucleolo"]],
    ["Citoplasma"],
  ]);
  assert.equal(root.children[0].children.at(-1).key, "root/0:Núcleo/0:Nucleolo");
  assert.equal(root.children[0].children[0].pos, md.indexOf("- **ADN"));
});

test("nivel 2: máximo 8 puntos por apartado", () => {
  const root = parseOutline("## A\n" + "- p\n".repeat(11), "x", 2);
  const points = root.children[0].children;
  assert.equal(points.length, 9);
  assert.equal(points.at(-1).text, "+3");
});

test("nivel 3: sublistas, párrafos, fórmulas, cabeceras de tabla y texto alternativo", () => {
  assert.deepEqual(tree(parseOutline(md, "x", 3)), [
    "Célula",
    ["Intro larga."],
    ["Núcleo",
      ["ADN: material genético", ["cromatina"]], ["membrana"], ["Gen: unidad de herencia."],
      ["E = mc^2"], ["Orgánulo · Función"], ["Corte de una célula"], ["Nucleolo"]],
    ["Citoplasma"],
  ]);
});

test("CRLF: mismas posiciones en el texto original", () => {
  const crlf = "# A\r\n\r\n## B\r\n- c\r\n";
  const b = parseOutline(crlf, "x", 2).children[0];
  assert.deepEqual([b.text, b.pos, b.children[0].pos], ["B", crlf.indexOf("## B"), crlf.indexOf("- c")]);
});

test("texto largo: hasta 3 líneas sin solaparse; el nivel 1 en una", () => {
  const long = "## " + "palabra ".repeat(40) + "\n## otro\n";
  assert.equal(layout(parseOutline(long, "x"), new Set(), measure).items[1].lines.length, 1);
  const [, a, b] = layout(parseOutline(long, "x", 2), new Set(), measure).items;
  assert.equal(a.lines.length, 3);
  assert.ok(a.lines[2].endsWith("…"));
  assert.ok(a.lines.every((l) => measure(l) <= a.w - 28));
  assert.ok(b.y >= a.y + a.h);
});

test("profundidad y búsqueda sin acentos", () => {
  const root = parseOutline(md, "x");
  assert.deepEqual([...foldTo(root, 1)], ["root/0:Núcleo"]);
  assert.equal(foldTo(root, 0).size, 0);
  assert.deepEqual(findNodes(root, "NUCLEOLO"), [
    { key: "root/0:Núcleo/0:Nucleolo", up: ["root", "root/0:Núcleo"] },
  ]);
  assert.deepEqual(findNodes(root, " "), []);
});

test("SVG: texto escapado, colores fijos y ramas contraídas", () => {
  const root = parseOutline('# a<b & "c"\n## B\n### C\n', "x");
  const laid = layout(root, foldTo(root, 1), measure);
  const svg = outlineSvg(laid, { titulo: "<t>\u0001", oscuro: false, measure });
  assert.ok(svg.includes("a&lt;b &amp; &quot;c&quot;"));
  assert.ok(svg.includes("<title>&lt;t&gt;</title>"));
  assert.ok(!svg.includes("var(") && !svg.includes(">C<"));
  assert.ok(svg.includes("textLength=") && svg.includes("<circle"));
  // Etiquetas equilibradas y sin `<` ni `&` sueltos.
  const open = [];
  for (const [, close, name, self] of svg.matchAll(/<(\/?)([a-z]+)[^<>]*?(\/?)>/g)) {
    if (close) assert.equal(open.pop(), name);
    else if (!self) open.push(name);
  }
  assert.deepEqual(open, []);
  assert.ok(!/&(?!amp;|lt;|gt;|quot;)/.test(svg));
});
