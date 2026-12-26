import type { CompletionContext, CompletionResult } from "@codemirror/autocomplete";
import { i18n } from "./i18n.svelte";

/** [emoji, palabras en español, palabras en inglés] */
export type Emoji = [string, string, string];
export type Group = { name: string; items: Emoji[] };
export const keywords = (e: Emoji) => e[i18n.lang === "en" ? 2 : 1];

export const GROUPS: Group[] = [
  { name: "Ciencia", items: [
    ["🧬", "adn genetica dna", "dna genetics dna"], ["🔬", "microscopio", "microscope"], ["🧪", "probeta tubo ensayo", "test tube"], ["⚗️", "alambique quimica", "alembic chemistry"],
    ["🦠", "microbio bacteria virus", "microbe bacteria virus"], ["🧫", "placa petri cultivo", "petri dish culture"], ["💉", "jeringa inyeccion", "syringe injection"], ["💊", "pastilla farmaco", "pill drug"],
    ["🩺", "estetoscopio", "stethoscope"], ["🧠", "cerebro neurona", "brain neuron"], ["🫀", "corazon organo", "heart organ"], ["🫁", "pulmones", "lungs"], ["🦴", "hueso", "bone"],
    ["🧲", "iman", "magnet"], ["⚛️", "atomo fisica", "atom physics"], ["🔭", "telescopio", "telescope"], ["🌡️", "termometro temperatura", "thermometer temperature"], ["🌱", "brote planta", "sprout plant"],
    ["🌿", "hierba hoja", "herb leaf"], ["🍄", "hongo seta", "mushroom fungus"], ["🧀", "queso lacteo", "cheese dairy"], ["🍷", "vino fermentacion", "wine fermentation"], ["🍺", "cerveza fermentacion", "beer fermentation"],
    ["🥛", "leche", "milk"], ["🍞", "pan levadura", "bread yeast"], ["🥼", "bata laboratorio", "lab coat"], ["🥽", "gafas proteccion", "goggles protection"], ["🧤", "guantes", "gloves"],
    ["🧊", "hielo frio", "ice cold"], ["🔥", "fuego", "fire"], ["💧", "gota agua", "drop water"], ["⚡", "rayo energia", "lightning energy"], ["♻️", "reciclaje", "recycling"],
  ] },
  { name: "Estudio", items: [
    ["📚", "libros", "books"], ["📖", "libro abierto", "open book"], ["📝", "nota apuntes", "note memo"], ["✏️", "lapiz", "pencil"], ["🖊️", "boligrafo", "pen"], ["📓", "cuaderno", "notebook"],
    ["📒", "libreta", "ledger"], ["📑", "marcadores", "tabs"], ["🔖", "marcador", "bookmark"], ["📌", "chincheta", "pushpin"], ["📎", "clip", "paperclip"], ["🗂️", "carpetas", "folders"],
    ["📅", "calendario", "calendar"], ["⏰", "alarma", "alarm"], ["⌛", "reloj arena tiempo", "hourglass time"], ["🎓", "graduacion", "graduation"], ["🏫", "escuela", "school"],
    ["🧮", "abaco calculo", "abacus calculation"], ["💻", "portatil ordenador", "laptop computer"], ["📊", "grafico barras", "chart bars"], ["📈", "grafico subida", "chart up"], ["📉", "grafico bajada", "chart down"],
    ["🔍", "buscar lupa", "search magnifier"], ["💡", "idea bombilla", "idea bulb"], ["❓", "pregunta", "question"], ["❗", "importante exclamacion", "important exclamation"], ["⭐", "estrella", "star"],
    ["🎯", "objetivo diana", "target goal"], ["✅", "hecho check", "done check"], ["❌", "error cruz", "error cross"], ["⚠️", "aviso advertencia", "warning"], ["🏆", "trofeo", "trophy"],
  ] },
  { name: "Caras", items: [
    ["😀", "sonrisa feliz", "smile happy"], ["😄", "alegre", "cheerful"], ["😂", "risa", "laugh"], ["🙂", "contento", "content"], ["😉", "guino", "wink"], ["😍", "encantado", "love"],
    ["🤔", "pensando duda", "thinking doubt"], ["😅", "apuro", "sweat"], ["😮", "sorpresa", "surprise"], ["😴", "sueno", "sleep"], ["😎", "gafas", "cool glasses"], ["🤓", "empollon", "nerd"],
    ["😭", "llanto", "crying"], ["😡", "enfado", "angry"], ["🥳", "fiesta", "party"], ["🤯", "mente explota", "mind blown"], ["😬", "nervios", "grimace"], ["🥲", "emocion", "touched"],
  ] },
  { name: "Gestos", items: [
    ["👍", "bien pulgar", "thumbs up good"], ["👎", "mal", "thumbs down"], ["👏", "aplauso", "applause"], ["🙌", "celebrar", "celebrate"], ["🙏", "gracias por favor", "thanks please"], ["💪", "fuerza", "strength"],
    ["👀", "ojos mirar", "eyes look"], ["✍️", "escribir", "writing"], ["🤝", "acuerdo", "deal"], ["👉", "derecha", "right"], ["✌️", "paz", "peace"],
  ] },
  { name: "Naturaleza", items: [
    ["🌍", "mundo tierra", "world earth"], ["🌳", "arbol", "tree"], ["🌸", "flor", "flower"], ["🌻", "girasol", "sunflower"], ["🍀", "trebol", "clover"], ["🌵", "cactus", "cactus"],
    ["🐛", "oruga bicho", "caterpillar bug"], ["🐝", "abeja", "bee"], ["🦋", "mariposa", "butterfly"], ["🐟", "pez", "fish"], ["🐭", "raton", "mouse"], ["🐇", "conejo", "rabbit"],
    ["🐕", "perro", "dog"], ["🐈", "gato", "cat"], ["🌙", "luna", "moon"], ["☀️", "sol", "sun"], ["⛅", "nube", "cloud"], ["🌈", "arcoiris", "rainbow"],
  ] },
  { name: "Comida", items: [
    ["🍎", "manzana", "apple"], ["🍌", "platano", "banana"], ["🍇", "uvas", "grapes"], ["🍅", "tomate", "tomato"], ["🥑", "aguacate", "avocado"], ["🍜", "fideos ramen", "noodles ramen"],
    ["🍣", "sushi", "sushi"], ["🍚", "arroz", "rice"], ["🍳", "huevo", "egg"], ["☕", "cafe", "coffee"], ["🍵", "te", "tea"], ["🧋", "bubble tea", "bubble tea"],
  ] },
  { name: "Símbolos", items: [
    ["❤️", "corazon amor", "heart love"], ["💙", "corazon azul", "blue heart"], ["💚", "corazon verde", "green heart"], ["🔴", "circulo rojo", "red circle"], ["🟢", "circulo verde", "green circle"],
    ["🔵", "circulo azul", "blue circle"], ["🟡", "circulo amarillo", "yellow circle"], ["➕", "mas", "plus"], ["➖", "menos", "minus"], ["➡️", "flecha derecha", "arrow right"],
    ["⬆️", "flecha arriba", "arrow up"], ["🔁", "repetir", "repeat"], ["✨", "brillo", "sparkle"], ["🔒", "candado", "lock"], ["🔑", "llave", "key"], ["🏷️", "etiqueta", "label tag"],
    ["📍", "ubicacion", "location"], ["🚀", "cohete", "rocket"], ["🧩", "puzle", "puzzle"], ["⚙️", "ajustes engranaje", "settings gear"], ["🛠️", "herramientas", "tools"], ["🔗", "enlace", "link"],
  ] },
];

export const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

const options = () => GROUPS.flatMap((g) =>
  g.items.flatMap((e) => keywords(e).split(" ").map((kw) => ({ label: `:${kw}`, detail: e[0], apply: e[0], type: "text" })))
);

export function emojiCompletion(ctx: CompletionContext): CompletionResult | null {
  const m = ctx.matchBefore(/:[\p{L}][\p{L}\d_]+$/u);
  if (!m) return null;
  const before = m.from > 0 ? ctx.state.sliceDoc(m.from - 1, m.from) : "";
  if (before && !/\s/.test(before)) return null;
  return { from: m.from, options: options(), validFor: /^:[\p{L}\d_]*$/u };
}