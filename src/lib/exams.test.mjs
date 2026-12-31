import test from "node:test";
import assert from "node:assert/strict";
import { countdown, daysLeft, upcomingExams } from "./exams.ts";

const hoy = new Date(2026, 2, 28, 18, 30); // víspera del cambio de hora europeo
const t = (s, p) => s.replace("{n}", p?.n);
const sub = (id, ...fechas) => ({ id, nombre: id, parciales: fechas.map((fecha, i) => ({ id: `${id}${i}`, nombre: `P${i + 1}`, fecha })) });

test("días hasta el parcial", () => {
  assert.equal(daysLeft("", hoy), null);
  assert.equal(daysLeft("no-es-fecha", hoy), null);
  assert.equal(countdown("2026-03-28", t, hoy), "Hoy");
  assert.equal(countdown("2026-03-29", t, hoy), "Mañana");
  assert.equal(countdown("2026-03-30", t, hoy), "Faltan 2 días");
  assert.equal(countdown("2026-03-27", t, hoy), "Pasado");
});

test("próximos parciales: ordenados, sin pasados ni sin fecha", () => {
  const r = upcomingExams([sub("a", "2026-05-01", "", "2026-01-01"), sub("b", "2026-04-01", "2026-05-01")], hoy);
  assert.deepEqual(r.map((e) => e.parcial.id), ["b0", "a0", "b1"]);
});
