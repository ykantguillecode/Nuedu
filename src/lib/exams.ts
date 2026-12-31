// Cuenta atrás hasta los parciales. Las fechas son "AAAA-MM-DD" en hora local.
import type { Parcial, Subject } from "./api";

/** Días naturales desde `hoy`; `null` sin fecha válida. El redondeo absorbe el cambio de hora. */
export function daysLeft(iso: string, hoy = new Date()): number | null {
  if (!iso) return null;
  const days = Math.round((new Date(iso + "T00:00:00").getTime() - new Date(hoy).setHours(0, 0, 0, 0)) / 86400000);
  return Number.isNaN(days) ? null : days;
}

export function countdown(iso: string, t: (s: string, p?: Record<string, string | number>) => string, hoy = new Date()) {
  const d = daysLeft(iso, hoy);
  if (d === null) return "";
  if (d > 1) return t("Faltan {n} días", { n: d });
  if (d === 1) return t("Mañana");
  if (d === 0) return t("Hoy");
  return t("Pasado");
}

/** Parciales de hoy en adelante, del más cercano al más lejano. */
export function upcomingExams(subjects: Subject[], hoy = new Date()): { subject: Subject; parcial: Parcial }[] {
  return subjects
    .flatMap((subject) => subject.parciales.map((parcial) => ({ subject, parcial })))
    .filter((e) => (daysLeft(e.parcial.fecha, hoy) ?? -1) >= 0)
    .sort((a, b) => a.parcial.fecha.localeCompare(b.parcial.fecha));
}
