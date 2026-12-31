import { invoke } from "@tauri-apps/api/core";

export type Ambito =
  | { tipo: "boveda" }
  | { tipo: "asignatura"; id: string }
  | { tipo: "parcial"; asignatura: string; id: string }
  | { tipo: "nota"; path: string };
export type Tarjeta = {
  id: string; tipo: "Manual" | "Definicion" | "Hueco" | "Lista" | "Tabla" | "Formula";
  pregunta: string; respuesta: string; nota: string; linea: number; contexto: string;
};
export type Estado = { facilidad: number; intervalo: number; repeticiones: number; lapsos: number; vence: number; suspendida: boolean };
export type Calificacion = "Otra" | "Dificil" | "Bien" | "Facil";
export type Cola = { tarjetas: Tarjeta[]; pendientes: number; nuevas: number; total: number };
export type TipoPregunta = "Test" | "VerdaderoFalso" | "Corta" | "Desarrollo";
export type Opciones = { n: number; tipos: TipoPregunta[]; semilla: number };
export type Pregunta = {
  tipo: TipoPregunta; enunciado: string; opciones: string[]; correcta: number | null;
  respuesta: string; tarjeta: string; nota: string; linea: number;
};
export type Respuesta = { opcion: number | null; texto: string; puntos: number | null };
export type Resultado = { nota: number; puntos: number[]; aviso: string | null };
export type ResumenExamen = { fecha: number; nota: number; preguntas: number; segundos: number; ambito: Ambito };

export const estudio = {
  cardsQueue: (ambito: Ambito, hoy: number, nuevas: number) => invoke<Cola>("cards_queue", { ambito, hoy, nuevas }),
  cardsGrade: (id: string, calificacion: Calificacion, hoy: number) => invoke<Estado>("cards_grade", { id, calificacion, hoy }),
  cardsSuspend: (id: string, suspendida: boolean) => invoke<void>("cards_suspend", { id, suspendida }),
  examBuild: (ambito: Ambito, opciones: Opciones) => invoke<Pregunta[]>("exam_build", { ambito, opciones }),
  examFinish: (ambito: Ambito, preguntas: Pregunta[], respuestas: Respuesta[], penalizacion: number, segundos: number) =>
    invoke<Resultado>("exam_finish", { ambito, preguntas, respuestas, penalizacion, segundos }),
  examHistory: () => invoke<ResumenExamen[]>("exam_history"),
};
