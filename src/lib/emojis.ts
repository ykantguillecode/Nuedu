import type { CompletionContext, CompletionResult } from "@codemirror/autocomplete";

export type Group = { name: string; items: [string, string][] };

export const GROUPS: Group[] = [
  { name: "Ciencia", items: [
    ["🧬", "adn genetica dna"], ["🔬", "microscopio"], ["🧪", "probeta tubo ensayo"], ["⚗️", "alambique quimica"],
    ["🦠", "microbio bacteria virus"], ["🧫", "placa petri cultivo"], ["💉", "jeringa inyeccion"], ["💊", "pastilla farmaco"],
    ["🩺", "estetoscopio"], ["🧠", "cerebro neurona"], ["🫀", "corazon organo"], ["🫁", "pulmones"], ["🦴", "hueso"],
    ["🧲", "iman"], ["⚛️", "atomo fisica"], ["🔭", "telescopio"], ["🌡️", "termometro temperatura"], ["🌱", "brote planta"],
    ["🌿", "hierba hoja"], ["🍄", "hongo seta"], ["🧀", "queso lacteo"], ["🍷", "vino fermentacion"], ["🍺", "cerveza fermentacion"],
    ["🥛", "leche"], ["🍞", "pan levadura"], ["🥼", "bata laboratorio"], ["🥽", "gafas proteccion"], ["🧤", "guantes"],
    ["🧊", "hielo frio"], ["🔥", "fuego"], ["💧", "gota agua"], ["⚡", "rayo energia"], ["♻️", "reciclaje"],
  ] },
  { name: "Estudio", items: [
    ["📚", "libros"], ["📖", "libro abierto"], ["📝", "nota apuntes"], ["✏️", "lapiz"], ["🖊️", "boligrafo"], ["📓", "cuaderno"],
    ["📒", "libreta"], ["📑", "marcadores"], ["🔖", "marcador"], ["📌", "chincheta"], ["📎", "clip"], ["🗂️", "carpetas"],
    ["📅", "calendario"], ["⏰", "alarma"], ["⌛", "reloj arena tiempo"], ["🎓", "graduacion"], ["🏫", "escuela"],
    ["🧮", "abaco calculo"], ["💻", "portatil ordenador"], ["📊", "grafico barras"], ["📈", "grafico subida"], ["📉", "grafico bajada"],
    ["🔍", "buscar lupa"], ["💡", "idea bombilla"], ["❓", "pregunta"], ["❗", "importante exclamacion"], ["⭐", "estrella"],
    ["🎯", "objetivo diana"], ["✅", "hecho check"], ["❌", "error cruz"], ["⚠️", "aviso advertencia"], ["🏆", "trofeo"],
  ] },
  { name: "Caras", items: [
    ["😀", "sonrisa feliz"], ["😄", "alegre"], ["😂", "risa"], ["🙂", "contento"], ["😉", "guino"], ["😍", "encantado"],
    ["🤔", "pensando duda"], ["😅", "apuro"], ["😮", "sorpresa"], ["😴", "sueno"], ["😎", "gafas"], ["🤓", "empollon"],
    ["😭", "llanto"], ["😡", "enfado"], ["🥳", "fiesta"], ["🤯", "mente explota"], ["😬", "nervios"], ["🥲", "emocion"],
  ] },
  { name: "Gestos", items: [
    ["👍", "bien pulgar"], ["👎", "mal"], ["👏", "aplauso"], ["🙌", "celebrar"], ["🙏", "gracias por favor"], ["💪", "fuerza"],
    ["👀", "ojos mirar"], ["✍️", "escribir"], ["🤝", "acuerdo"], ["👉", "derecha"], ["✌️", "paz"],
  ] },
  { name: "Naturaleza", items: [
    ["🌍", "mundo tierra"], ["🌳", "arbol"], ["🌸", "flor"], ["🌻", "girasol"], ["🍀", "trebol"], ["🌵", "cactus"],
    ["🐛", "oruga bicho"], ["🐝", "abeja"], ["🦋", "mariposa"], ["🐟", "pez"], ["🐭", "raton"], ["🐇", "conejo"],
    ["🐕", "perro"], ["🐈", "gato"], ["🌙", "luna"], ["☀️", "sol"], ["⛅", "nube"], ["🌈", "arcoiris"],
  ] },
  { name: "Comida", items: [
    ["🍎", "manzana"], ["🍌", "platano"], ["🍇", "uvas"], ["🍅", "tomate"], ["🥑", "aguacate"], ["🍜", "fideos ramen"],
    ["🍣", "sushi"], ["🍚", "arroz"], ["🍳", "huevo"], ["☕", "cafe"], ["🍵", "te"], ["🧋", "bubble tea"],
  ] },
  { name: "Símbolos", items: [
    ["❤️", "corazon amor"], ["💙", "corazon azul"], ["💚", "corazon verde"], ["🔴", "circulo rojo"], ["🟢", "circulo verde"],
    ["🔵", "circulo azul"], ["🟡", "circulo amarillo"], ["➕", "mas"], ["➖", "menos"], ["➡️", "flecha derecha"],
    ["⬆️", "flecha arriba"], ["🔁", "repetir"], ["✨", "brillo"], ["🔒", "candado"], ["🔑", "llave"], ["🏷️", "etiqueta"],
    ["📍", "ubicacion"], ["🚀", "cohete"], ["🧩", "puzle"], ["⚙️", "ajustes engranaje"], ["🛠️", "herramientas"], ["🔗", "enlace"],
  ] },
];

export const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

const OPTIONS = GROUPS.flatMap((g) =>
  g.items.flatMap(([c, k]) => k.split(" ").map((kw) => ({ label: `:${kw}`, detail: c, apply: c, type: "text" })))
);

export function emojiCompletion(ctx: CompletionContext): CompletionResult | null {
  const m = ctx.matchBefore(/:[\p{L}][\p{L}\d_]+$/u);
  if (!m) return null;
  const before = m.from > 0 ? ctx.state.sliceDoc(m.from - 1, m.from) : "";
  if (before && !/\s/.test(before)) return null;
  return { from: m.from, options: OPTIONS, validFor: /^:[\p{L}\d_]*$/u };
}