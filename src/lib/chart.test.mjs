import { test } from "node:test";
import assert from "node:assert/strict";
import { chartSvg } from "./chart.ts";

test("barras con varias series y negativos", () => {
  const svg = chartSvg("tipo: barras\ntitulo: <Notas>\nx: P1, P2\nA: 6, -2\nB: 7.5, 8", true);
  assert.equal(svg.match(/class="barra"/g).length, 4);
  assert.ok(svg.includes("&lt;Notas&gt;"));
  assert.ok(!svg.includes("NaN"));
});

test("linea, puntos y todo ceros", () => {
  assert.ok(chartSvg("tipo: linea\nx: a, b\nS: 0, 0", false).includes("<polyline"));
  assert.ok(!chartSvg("tipo: puntos\nx: a, b\nS: 1, 2", false).includes("<polyline"));
});

test("entradas inválidas", () => {
  for (const bad of ["", "x: a", "S: 1", "x: a\nS: uno", "x: a, b\nS: 1", "tipo: tarta\nx: a\nS: 1", "x: a\nS: ", "basura"])
    assert.throws(() => chartSvg(bad, false), Error, bad);
});
