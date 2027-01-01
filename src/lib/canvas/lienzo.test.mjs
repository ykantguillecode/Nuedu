import { test } from "node:test";
import assert from "node:assert/strict";
import { anotar, dentro, deshacer, historia, mover, rehacer, tocados } from "./model.ts";
import { aSvg, deSvg } from "./svg.ts";
import { Cuaderno, cuadernos, vaciarLienzos } from "./guardado.ts";

// Node no trae DOMParser: basta con etiquetas y atributos entre comillas dobles.
globalThis.DOMParser = class {
  parseFromString(texto) {
    const pila = [{ children: [] }];
    for (const [, cierra, nombre, attrs, sola] of texto.matchAll(/<(\/?)([\w:]+)((?:\s+[\w:-]+="[^"]*")*)\s*(\/?)>/g)) {
      if (cierra) { pila.pop(); continue; }
      const a = Object.fromEntries([...attrs.matchAll(/([\w:-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
      const el = { localName: nombre, children: [], getAttribute: (k) => a[k] ?? null };
      pila.at(-1).children.push(el);
      if (!sola) pila.push(el);
    }
    return { documentElement: pila[0].children[0] };
  }
};

const trazo = (puntos, d = "M0 0Z") => ({ puntos, color: "#c62828", grosor: 6, d });
const lienzo = { ancho: 794, alto: 1123, trazos: [trazo([[1.5, 2, 0.5], [30, 40.25, 1]]), trazo([[200, 200, 0.5]])] };

test("ida y vuelta por SVG, sin fiarse de d", () => {
  assert.deepEqual(deSvg(aSvg(lienzo)), { ...lienzo, trazos: lienzo.trazos.map((t) => ({ ...t, d: "" })) });
});

test("un SVG ajeno, roto o malicioso no se edita", () => {
  const svg = aSvg(lienzo);
  assert.equal(deSvg("<svg><path d=\"M0 0\"/></svg>"), null);
  assert.equal(deSvg("no es XML"), null);
  for (const [de, a] of [
    ['fill="#c62828"', 'fill="url(https://e.org/x)"'], ['data-g="6"', 'data-g="1e9"'], ["1.5,2,0.5", "NaN,2,0.5"],
    ["1.5,2,0.5", "1.5,2"], ["</svg>", "<script>x</script></svg>"], ["</svg>", '<path fill="#000000"/></svg>'],
    ['data-g="6"', 'data-g="6" transform="scale(2)"'], ['width="794"', 'width=""'],
  ]) assert.equal(deSvg(svg.replace(de, a)), null, a);
  // `d` y los manejadores se ignoran: al guardar se reescriben desde los puntos.
  const limpio = deSvg(svg.replace('d="M0 0Z"', 'd="javascript:1" onload="alert(1)"'));
  assert.ok(!aSvg(limpio).includes("onload") && !aSvg(limpio).includes("javascript"));
});

test("tocar, seleccionar, mover, borrar y deshacer", () => {
  const [a, b] = lienzo.trazos;
  assert.deepEqual([...tocados(lienzo.trazos, 15, 22, 2)], [a]);
  assert.equal(tocados(lienzo.trazos, 100, 100, 5).size, 0);
  assert.deepEqual([...dentro(lienzo.trazos, { x1: 250, y1: 250, x2: 150, y2: 150 })], [b]);
  const movidos = mover(lienzo.trazos, new Set([b]), 5, -5);
  assert.deepEqual([movidos[1].puntos, movidos[1].d, movidos[0]], [[[205, 195, 0.5]], "", a]);
  let h = anotar(historia(lienzo.trazos), [a]);
  h = deshacer(h);
  assert.deepEqual(h.trazos, lienzo.trazos);
  assert.deepEqual(rehacer(h).trazos, [a]);
});

test("guardar: espera al trazo pendiente, solo el último estado y sin pisar", async () => {
  let disco = "v0", escritos = [], terminar;
  const c = new Cuaderno("v0", async (esperado, svg) => {
    if (disco !== esperado) return { estado: "conflicto", disco };
    escritos.push((disco = svg));
    return { estado: "ok" };
  });
  cuadernos.set("/v/l.svg", c);
  c.acabando = new Promise((r) => (terminar = r)).then(() => c.cambiar("v2"));
  c.cambiar("v1");
  const vaciado = vaciarLienzos();
  terminar();
  assert.equal(await vaciado, true);
  assert.deepEqual(escritos, ["v2"]);
  disco = "de fuera";
  c.cambiar("v3");
  assert.equal(await vaciarLienzos("/v"), false);
  assert.equal(disco, "de fuera");
  assert.equal(await c.sobrescribir(), true);
  assert.equal(disco, "v3");
  cuadernos.clear();
});
