// Tarjetas, repaso y exámenes: pestañas, ámbitos y utilidades de las dos vistas.
import { tick } from "svelte";
import { EditorView } from "@codemirror/view";
import katex from "katex";
import { t } from "../i18n.svelte";
import { ws, type Tab } from "../workspace.svelte";
import type { Ambito, Tarjeta } from "../api/estudio";

const PREFIJO = { repaso: "repaso:", examen: "examen:" };
type Vista = keyof typeof PREFIJO;

const titulo = (vista: Vista, nombre: string) => `${vista === "repaso" ? t("Repaso") : t("Examen")}: ${nombre}`;

function abrir(vista: Vista, ambito: Ambito, nombre: string) {
  ws.openView(vista, PREFIJO[vista] + JSON.stringify(ambito), titulo(vista, nombre));
}
export const repasar = (ambito: Ambito, nombre: string) => abrir("repaso", ambito, nombre);
export const examinar = (ambito: Ambito, nombre: string) => abrir("examen", ambito, nombre);

export const ambitoDe = (tab: Tab): Ambito => JSON.parse(tab.path.slice(tab.path.indexOf(":") + 1));

const sinMd = (path: string) => path.split("/").pop()!.replace(/\.md$/i, "");

export function nombreAmbito(a: Ambito): string {
  if (a.tipo === "boveda") return t("Toda la bóveda");
  if (a.tipo === "nota") return sinMd(a.path);
  const s = ws.subjectById(a.tipo === "asignatura" ? a.id : a.asignatura);
  if (a.tipo === "asignatura") return s?.nombre ?? a.id;
  return `${s?.nombre ?? a.asignatura} · ${s?.parciales.find((p) => p.id === a.id)?.nombre ?? a.id}`;
}

/** Opciones del selector: bóveda, asignaturas, parciales y la nota en uso. */
export function ambitos(actual: Ambito) {
  const nota = ws.lastNoteId === null ? undefined : ws.byId(ws.lastNoteId);
  const lista: Ambito[] = [
    { tipo: "boveda" },
    ...(ws.has("asignaturas") ? ws.subjects : []).flatMap((s): Ambito[] => [
      { tipo: "asignatura", id: s.id },
      ...s.parciales.map((p): Ambito => ({ tipo: "parcial", asignatura: s.id, id: p.id })),
    ]),
    ...(nota ? [{ tipo: "nota", path: nota.path } as Ambito] : []),
  ];
  const valor = JSON.stringify(actual);
  if (!lista.some((a) => JSON.stringify(a) === valor)) lista.push(actual);
  return lista.map((a) => ({ value: JSON.stringify(a), label: nombreAmbito(a) }));
}

/** Cambia el ámbito de la pestaña; si ya hay otra con ese ámbito, va a ella. */
export function cambiarAmbito(tab: Tab, vista: Vista, valor: string): boolean {
  const path = PREFIJO[vista] + valor;
  const otra = ws.tabByPath(path);
  if (otra) {
    ws.activeId = otra.id;
    return false;
  }
  tab.path = path;
  tab.name = titulo(vista, nombreAmbito(JSON.parse(valor)));
  return true;
}

/** Las tarjetas salen del disco: antes se guarda lo pendiente. */
export async function guardarTodo() {
  for (const tab of ws.tabs.filter((x) => x.dirty)) await ws.saveAll(tab.id);
}

export async function irALinea(nota: string, linea: number) {
  await ws.open(nota);
  await tick();
  const view = ws.view;
  if (!view || ws.active?.path !== nota) return;
  const { from } = view.state.doc.line(Math.min(Math.max(linea, 1), view.state.doc.lines));
  view.dispatch({ selection: { anchor: from }, effects: EditorView.scrollIntoView(from, { y: "center" }) });
  view.focus();
}

/** Día local desde 1970. */
export const hoy = (ahora = new Date()) => Math.floor((ahora.getTime() - ahora.getTimezoneOffset() * 60_000) / 86_400_000);

export const reloj = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

export const consigna = (tipo: Tarjeta["tipo"]) =>
  ({
    Manual: t("Pregunta"),
    Definicion: t("Define"),
    Hueco: t("Completa el hueco"),
    Lista: t("Enumera"),
    Tabla: t("Características de"),
    Formula: t("Escribe la fórmula"),
  })[tipo];

const escapar = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** Texto de una nota a HTML: solo fórmulas, negrita y código; lo demás va escapado. */
export function html(texto: string): string {
  // Los índices impares de `split` son los delimitadores capturados.
  return texto
    .split(/(\$\$[^$]+\$\$|\$[^$\n]+\$|`[^`\n]+`|\*\*[^*\n]+\*\*)/)
    .map((p, i) => {
      if (i % 2 === 0) return escapar(p);
      if (p.startsWith("`")) return `<code>${escapar(p.slice(1, -1))}</code>`;
      if (p.startsWith("*")) return `<strong>${escapar(p.slice(2, -2))}</strong>`;
      const display = p.startsWith("$$");
      const tex = display ? p.slice(2, -2) : p.slice(1, -1);
      return katex.renderToString(tex, { displayMode: display, throwOnError: false, trust: false });
    })
    .join("");
}
