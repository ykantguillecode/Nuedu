import { test } from "node:test";
import assert from "node:assert/strict";
import { aGrafica, ejes } from "./boceto.ts";
import { formulasMalas } from "./formulas.ts";
import { chartSvg } from "../chart.ts";
import { setLang } from "../i18n.svelte.ts";

setLang("es"); // la CI corre en inglés

const trazo = (puntos) => ({ puntos: puntos.map(([x, y]) => [x, y, 0.5]), color: "#1a1a1a", grosor: 3, d: "" });
// Ejes a mano: x de 100 a 500 (abajo, y=400), y de 400 a 100. Datos 0..10 en ambos.
const ejeX = trazo([[100, 400], [300, 402], [500, 399]]);
const ejeY = trazo([[100, 400], [99, 250], [101, 100]]);
const curva = (f) => trazo(Array.from({ length: 41 }, (_, i) => [100 + i * 10, 400 - f(i / 4) * 30]));
const rango = { xmin: 0, xmax: 10, ymin: 0, ymax: 10 };

function series(bloque) {
  const src = bloque.replace(/^```grafica\n|\n```$/g, "");
  assert.doesNotThrow(() => chartSvg(src, false));
  const num = (l) => l.slice(l.indexOf(":") + 1).split(",").map(Number);
  const [, x, ...ys] = src.split("\n");
  return { x: num(x), ys: ys.map(num) };
}

test("recta y parábola con error menor del 3 %", () => {
  const recta = (x) => 0.5 * x + 2, parabola = (x) => (x * x) / 10;
  const trazos = [ejeX, curva(recta), ejeY, curva(parabola)];
  const e = ejes(trazos);
  assert.deepEqual(e.trazos, [ejeX, ejeY]);
  const { x, ys } = series(aGrafica(trazos, e, rango));
  assert.equal(x.length, 10);
  [recta, parabola].forEach((f, s) => x.forEach((v, i) => assert.ok(Math.abs(ys[s][i] - f(v)) < 0.3, `${s}: ${v} ${ys[s][i]}`)));
});

test("ejes y curva dibujados al revés", () => {
  const alReves = (t) => trazo([...t.puntos].reverse());
  const trazos = [alReves(ejeX), alReves(ejeY), alReves(curva((x) => x))];
  const { x, ys } = series(aGrafica(trazos, ejes(trazos), rango));
  assert.deepEqual([x[0], x[9]], [0, 10]);
  assert.ok(Math.abs(ys[0][0]) < 0.3 && Math.abs(ys[0][9] - 10) < 0.3);
});

test("sin ejes claros se marcan a mano; una curva que vuelve atrás se rechaza", () => {
  assert.equal(ejes([curva((x) => x)]), null);
  const marcados = { izq: 100, der: 500, arriba: 100, abajo: 400 };
  const ele = trazo([[100, 100], [100, 400], [500, 400]]);
  assert.equal(series(aGrafica([ele, curva((x) => x)], marcados, rango)).ys.length, 1);
  const lazo = trazo([[120, 200], [400, 150], [200, 120]]);
  assert.throws(() => aGrafica([lazo], marcados, rango), /vuelve hacia atrás/);
  assert.throws(() => aGrafica([ele], marcados, rango), /ninguna curva/);
  assert.throws(() => aGrafica([curva((x) => x)], marcados, { ...rango, xmax: 0 }), /distintos/);
});

test("las fórmulas que KaTeX no entiende se señalan", () => {
  assert.deepEqual(formulasMalas("Sea $x^2$ y $$\\int_0^1 f$$, cuesta 5\\$."), []);
  assert.deepEqual(formulasMalas("$\\frac{1}{$ y $$x^{$$"), ["\\frac{1}{", "x^{"]);
});
