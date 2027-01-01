// Idioma de la aplicación (no de la bóveda). La clave es el texto en español;
// así también se traducen los errores que llegan de Rust.
import estudio from "./i18n/estudio";
import esquema from "./i18n/esquema";
import articulos from "./i18n/articulos";
import archivos from "./i18n/archivos";
import escritorio from "./i18n/escritorio";
import ocr from "./i18n/ocr";
import plugins from "./i18n/plugins";
import buscadores from "./i18n/buscadores";
import interfaz from "./i18n/interfaz";
import semantica from "./i18n/semantica";
import lienzo from "./i18n/lienzo";
import tex from "./i18n/tex";
import reconocer from "./i18n/reconocer";
import medios from "./i18n/medios";

export type Lang = "es" | "en";

function initial(): Lang {
  try {
    const v = localStorage.getItem("nuedu.lang");
    if (v === "es" || v === "en") return v;
  } catch { /* sin almacenamiento */ }
  return /^es\b/i.test(globalThis.navigator?.language ?? "es") ? "es" : "en";
}

export const i18n = $state({ lang: initial() });
export function setLang(lang: Lang) {
  i18n.lang = lang;
  try { localStorage.setItem("nuedu.lang", lang); } catch { /* sin almacenamiento */ }
}
/** Para fechas. */
export const locale = () => (i18n.lang === "es" ? "es-ES" : "en-US");

/** `{nombre}` se sustituye por `params.nombre`. */
export function t(es: string, params?: Record<string, unknown>): string {
  const s = i18n.lang === "en" ? (en[es] ?? es) : es;
  return params ? s.replace(/\{(\w+)\}/g, (m, k) => (k in params ? String(params[k]) : m)) : s;
}

// Mensajes de Rust con partes variables
const PATTERNS: [RegExp, string, string[]][] = [
  [/^(config\.json|subjects\.json) no válido: ([\s\S]*)$/, "{fichero} no válido: {error}", ["fichero", "error"]],
  [/^No se pudo guardar (.+?): ([\s\S]*)$/, "No se pudo guardar {fichero}: {error}", ["fichero", "error"]],
  [/^Falta la cabecera (.+)$/, "Falta la cabecera {nombre}", ["nombre"]],
  [/^No se pudo descargar: ([\s\S]*)$/, "No se pudo descargar: {error}", ["error"]],
];

/** Texto traducido de un error (de Rust o de JS). */
export function tError(error: unknown): string {
  const s = error instanceof Error ? error.message : String(error);
  for (const [re, key, names] of PATTERNS) {
    const m = re.exec(s);
    if (m) return t(key, Object.fromEntries(names.map((n, i) => [n, m[i + 1]])));
  }
  return t(s);
}

const base: Record<string, string> = {
  // Periodos
  "Parcial": "Midterm",
  "Parciales": "Midterms",
  "Trimestre": "Term",
  "Trimestres": "Terms",
  "Tema": "Topic",
  "Temas": "Topics",

  // Menús
  "Exportar como PDF…": "Export as PDF…",
  "Exportar como HTML…": "Export as HTML…",
  "Exportar como Markdown…": "Export as Markdown…",
  " en «{carpeta}»": " in “{carpeta}”",
  "Nota": "Note",
  "Asignatura": "Subject",
  "Importar PDF": "Import PDF",
  "Mover a «{nombre}»": "Move to “{nombre}”",
  "Asignar a {nombre}": "Assign to {nombre}",
  "Quitar de la asignatura": "Remove from subject",
  "Cambiar icono…": "Change icon…",
  "Quitar icono": "Remove icon",
  "Quitar de favoritos": "Remove from favorites",
  "Añadir a favoritos": "Add to favorites",
  "Abrir": "Open",
  "Mover a…": "Move to…",
  "Renombrar…": "Rename…",
  "Mover a la papelera": "Move to trash",
  "Abrir inicio de la asignatura": "Open subject page",
  "Nueva nota": "New note",
  "Nueva subcarpeta": "New subfolder",
  "Nueva carpeta": "New folder",
  "Importar PDF aquí…": "Import PDF here…",
  "Exportar carpeta como PDF…": "Export folder as PDF…",
  "Abrir otra carpeta…": "Open another folder…",
  "Cerrar": "Close",
  "Cerrar las demás": "Close others",
  "Cerrar todas": "Close all",
  "No se pudo acceder al portapapeles": "Could not access the clipboard",
  "Cortar": "Cut",
  "Copiar": "Copy",
  "Pegar": "Paste",
  "Pega con Ctrl+V (portapapeles no disponible)": "Paste with Ctrl+V (clipboard unavailable)",

  // Editor
  "Negrita": "Bold",
  "Cursiva": "Italic",
  "Mayús": "Shift",
  "Tachado": "Strikethrough",
  "Código en línea": "Inline code",
  "Título 1": "Heading 1",
  "Título 2": "Heading 2",
  "Título 3": "Heading 3",
  "Lista con viñetas": "Bulleted list",
  "Lista numerada": "Numbered list",
  "Lista de tareas": "Task list",
  "Cita": "Quote",
  "Bloque de código": "Code block",
  "Enlace": "Link",
  "Imagen": "Image",
  "Insertar enlace…": "Insert link…",
  "Insertar imagen…": "Insert image…",
  "Fórmula en línea": "Inline formula",
  "Fórmula en bloque": "Block formula",
  "Insertar emoji…": "Insert emoji…",
  "Insertar tabla": "Insert table",
  "Negrita (Ctrl+B)": "Bold (Ctrl+B)",
  "Cursiva (Ctrl+I)": "Italic (Ctrl+I)",
  "Lista con viñetas (Ctrl+Mayús+8)": "Bulleted list (Ctrl+Shift+8)",
  "Lista de tareas (Ctrl+Mayús+9)": "Task list (Ctrl+Shift+9)",
  "Herramientas de edición Markdown": "Markdown editing tools",
  "Más herramientas Markdown": "More Markdown tools",
  "texto del enlace": "link text",
  "descripción": "description",
  "ruta/de/imagen.png": "path/to/image.png",
  "Columna {n}": "Column {n}",
  "imagen": "image",
  "Ctrl+clic para abrir": "Ctrl+click to open",
  "Tarea completada": "Task done",
  "Fórmula matemática: {tex}": "Math formula: {tex}",
  "No se puede mostrar la imagen: {src}": "Cannot display the image: {src}",
  "Imagen guardada en adjuntos/, sin insertar: cambiaste de nota": "Image saved to adjuntos/ but not inserted: you switched notes",
  "No se pudo guardar la imagen: {error}": "Could not save the image: {error}",

  // Tablas
  "Arrastra para cambiar el ancho · doble clic para autoajustar": "Drag to resize · double-click to auto-fit",
  "Celda, fila {fila}, columna {columna}": "Cell, row {fila}, column {columna}",
  "Ajustar cada columna a su contenido": "Fit each column to its content",
  "Repartir el ancho por igual": "Distribute width evenly",
  "Quitar los anchos fijos": "Clear fixed widths",
  "Añadir fila al final": "Add row at the end",
  "Añadir columna al final": "Add column at the end",
  "Borrar la fila de la celda activa": "Delete the active cell's row",
  "Borrar la columna de la celda activa": "Delete the active cell's column",
  "Alinear columna a la izquierda": "Align column left",
  "Centrar columna": "Center column",
  "Alinear columna a la derecha": "Align column right",

  // Gráficas
  "Gráfica": "Chart",
  "Gráfica no válida: {error}": "Invalid chart: {error}",
  "Línea sin «:»: {linea}": "Line without “:”: {linea}",
  "Valor no numérico en «{serie}»: {valor}": "Non-numeric value in “{serie}”: {valor}",
  "Tipo desconocido: {tipo} (barras, linea o puntos)": "Unknown type: {tipo} (barras, linea or puntos)",
  "Falta la línea «x:»": "The “x:” line is missing",
  "Falta al menos una serie": "At least one series is required",
  "«{serie}» tiene {n} valores y «x» tiene {x}": "“{serie}” has {n} values and “x” has {x}",

  // Búsqueda dentro de la nota
  "Buscar": "Search",
  "Reemplazar": "Replace",
  "siguiente": "next",
  "anterior": "previous",
  "todas": "all",
  "mayús/minús": "match case",
  "regex": "regexp",
  "palabra completa": "whole word",
  "reemplazar": "replace",
  "reemplazar todo": "replace all",
  "cerrar": "close",
  "Ir a la línea": "Go to line",
  "ir": "go",
  "coincidencia actual": "current match",
  "en la línea": "on line",
  "coincidencia reemplazada en la línea $": "replaced match on line $",
  "$ coincidencias reemplazadas": "replaced $ matches",

  // Exportación
  "Falta la fuente {ruta}": "Missing font {ruta}",
  "(nota vacía)": "(empty note)",
  "{n} notas · {fecha}": "{n} notes · {fecha}",
  "Apuntes": "Study notes",
  "Exportado: {destino}": "Exported: {destino}",
  "Generando PDF…": "Generating PDF…",
  "PDF exportado: {destino}": "PDF exported: {destino}",
  "La carpeta no tiene notas": "The folder has no notes",
  "Generando PDF de {n} notas…": "Generating a PDF of {n} notes…",

  // Diálogos y estados
  "Aceptar": "OK",
  "Cancelar": "Cancel",
  "No se cambia de carpeta: hay notas sin guardar. {estado}": "Folder not changed: there are unsaved notes. {estado}",
  "Ya existe la asignatura «{nombre}»": "The subject “{nombre}” already exists",
  "La carpeta «{carpeta}» ya es de «{nombre}»": "The folder “{carpeta}” already belongs to “{nombre}”",
  "Ya existe «{nombre}»": "“{nombre}” already exists",
  "Nombre de parcial no válido o repetido": "Invalid or duplicate period name",
  "Nombre de la nota": "Note name",
  "Ej. Cultivos iniciadores": "E.g. Starter cultures",
  "Nombre de la asignatura": "Subject name",
  "Ej. Ingeniería Genética": "E.g. Genetic Engineering",
  "Renombrar «{nombre}»": "Rename “{nombre}”",
  "¿Mover la carpeta «{nombre}» y todo su contenido a la papelera?": "Move the folder “{nombre}” and all its contents to the trash?",
  "¿Mover la nota «{nombre}» a la papelera?": "Move the note “{nombre}” to the trash?",
  "Nueva carpeta en {nombre}": "New folder in {nombre}",
  "Ej. {ejemplo}": "E.g. {ejemplo}",
  "Movido": "Moved",
  "«{nombre}» se eliminó del disco; tienes cambios sin guardar": "“{nombre}” was deleted from disk; you have unsaved changes",
  "Abre una nota antes de soltar imágenes": "Open a note before dropping images",
  "Imágenes guardadas en adjuntos/, sin insertar: cambiaste de nota": "Images saved to adjuntos/ but not inserted: you switched notes",
  "Abre una carpeta antes de soltar archivos": "Open a folder before dropping files",
  "Importando PDF {i}/{n}: {archivo}…": "Importing PDF {i}/{n}: {archivo}…",
  "Terminando importación…": "Finishing import…",
  "Importado": "Imported",
  "{n} PDF con error: {lista}": "{n} PDFs failed: {lista}",
  "{n} archivo(s) ignorados: solo .pdf, .md e imágenes": "{n} file(s) skipped: only .pdf, .md and images",
  "PDF importado": "PDF imported",
  "{n} PDF importados": "{n} PDFs imported",
  "{n} con error: {lista}": "{n} failed: {lista}",
  "Esa carpeta no es una asignatura": "That folder is not a subject",
  "Editando…": "Editing…",
  "«{nombre}» cambió fuera de Nuedu: la otra versión está en «{copia}»": "“{nombre}” changed outside Nuedu: the other version is in “{copia}”",
  "Guardado": "Saved",
  "No se pudo guardar «{nombre}»: {error}": "Could not save “{nombre}”: {error}",
  "conflicto": "conflict",
  "No se pudo guardar «{nombre}». ¿Cerrar y perder los cambios?": "Could not save “{nombre}”. Close and lose the changes?",
  "Descartar cambios": "Discard changes",
  "«{nombre}» se actualizó desde el disco": "“{nombre}” was reloaded from disk",
  "{estado}. ¿Cerrar y perder los cambios?": "{estado}. Close and lose the changes?",
  "Cerrar sin guardar": "Close without saving",

  // Pantalla principal
  "Archivos": "Files",
  "Asignaturas": "Subjects",
  "Favoritos": "Favorites",
  "Etiquetas": "Tags",
  "Vistas": "Views",
  "Ajustes": "Settings",
  "Nuevo": "New",
  "Abrir otra carpeta (Ctrl+O)": "Open another folder (Ctrl+O)",
  "Abrir otra carpeta": "Open another folder",
  "Cerrar barra lateral": "Close sidebar",
  "Redimensionar barra lateral": "Resize sidebar",
  "Redimensionar panel de propiedades": "Resize properties panel",
  "Esquema de la nota (Ctrl+M)": "Note outline (Ctrl+M)",
  "Esquema de la nota": "Note outline",
  "Exportar nota": "Export note",
  "Propiedades (Ctrl+Alt+B)": "Properties (Ctrl+Alt+B)",
  "Propiedades": "Properties",
  "Elige una nota o crea una nueva.": "Pick a note or create a new one.",
  "Abre la carpeta donde guardas tus apuntes.": "Open the folder where you keep your notes.",
  "Nueva asignatura": "New subject",
  "Abrir carpeta": "Open folder",
  "Ctrl+O abrir · Ctrl+\\ barra lateral · Ctrl+S guardar · Ctrl+W cerrar pestaña": "Ctrl+O open · Ctrl+\\ sidebar · Ctrl+S save · Ctrl+W close tab",
  "Suelta aquí para añadir archivos": "Drop here to add files",
  "Sin carpeta": "No folder",
  "{n} palabras": "{n} words",
  "Pestañas anteriores": "Previous tabs",
  "Pestañas siguientes": "Next tabs",
  "Cerrar (Ctrl+W)": "Close (Ctrl+W)",
  "Cerrar {nombre}": "Close {nombre}",

  // Barra lateral
  "Nuevo {periodo}…": "New {periodo}…",
  "Nombre del {periodo}": "Name of the {periodo}",
  "Contraer": "Collapse",
  "Expandir": "Expand",
  "Nueva nota en {nombre}": "New note in {nombre}",
  "Más acciones": "More actions",
  "Más acciones de {nombre}": "More actions for {nombre}",
  "Aún no hay asignaturas. Créalas con «Nuevo».": "No subjects yet. Create them with “New”.",
  "Sin asignatura": "No subject",
  "(Carpeta raíz)": "(Root folder)",
  "Buscar carpeta": "Search folders",
  "Sin resultados": "No results",
  "Buscar en la bóveda…": "Search the vault…",
  "Buscar en la bóveda": "Search the vault",
  "No hay etiquetas en las notas.": "No tags in your notes.",
  "Quitar {nombre} de favoritos": "Remove {nombre} from favorites",
  "Aún no hay favoritos. Márcalos con la estrella de cada nota.": "No favorites yet. Mark them with the star on each note.",
  "Buscando…": "Searching…",
  "Cargando etiquetas…": "Loading tags…",
  "Escribe para buscar en todas las notas.": "Type to search all notes.",
  "No se encontraron notas.": "No notes found.",
  "Selecciona una etiqueta para ver sus notas.": "Select a tag to see its notes.",
  "No hay notas con esta etiqueta.": "No notes with this tag.",

  // Asignatura
  "Profesor/a": "Teacher",
  "Nombre": "Name",
  "Créditos": "Credits",
  "Cuatrimestre": "Semester",
  "1.º cuatrimestre": "Fall semester",
  "Faltan {n} días": "In {n} days",
  "Mañana": "Tomorrow",
  "Hoy": "Today",
  "Pasado": "Past",
  "¿Quitar la asignatura «{nombre}»? Las notas y carpetas se conservan.": "Remove the subject “{nombre}”? Notes and folders are kept.",
  "Quitar asignatura": "Remove subject",
  "Renombrar asignatura": "Rename subject",
  "¿Quitar «{nombre}»? Las notas se conservan.": "Remove “{nombre}”? Notes are kept.",
  "Quitar": "Remove",
  "Renombrar": "Rename",
  "Quitar «{nombre}»": "Remove “{nombre}”",
  "Sin notas": "No notes",
  "Próximo examen:": "Next exam:",
  "Sin exámenes programados": "No exams scheduled",
  "Aún no hay {periodos}. Añade uno para poner fecha de examen y agrupar notas.": "No {periodos} yet. Add one to set an exam date and group notes.",
  "Fecha del examen de {nombre}": "Exam date for {nombre}",
  "Sin {periodo}": "No {periodo}",
  "Asignar a…": "Assign to…",
  "Recientes": "Recent",
  "Todavía no hay notas": "No notes yet",
  "Ficha": "Details",
  "Color": "Color",
  "Descripción y objetivos": "Description and goals",
  "Temario, criterios de evaluación, enlaces útiles…": "Syllabus, grading criteria, useful links…",
  "Esta asignatura ya no existe.": "This subject no longer exists.",

  // Propiedades de la nota
  "Cambiar icono": "Change icon",
  "Añadir icono": "Add icon",
  "Según la carpeta": "From the folder",
  "Ninguno": "None",
  "Fecha": "Date",
  "Letra de la nota": "Note font",
  "La de la bóveda": "Vault default",
  "Quitar etiqueta {tag}": "Remove tag {tag}",
  "Quitar etiqueta": "Remove tag",
  "Añadir etiqueta": "Add tag",
  "Añadir…": "Add…",

  // Emojis (los nombres de grupo están en emojis.ts)
  "Elegir emoji": "Choose an emoji",
  "Buscar (adn, libro, idea…)": "Search (dna, book, idea…)",
  "Pega cualquier emoji": "Paste any emoji",
  "Otro emoji": "Other emoji",
  "Usar": "Use",
  "Ciencia": "Science",
  "Estudio": "Study",
  "Caras": "Faces",
  "Gestos": "Gestures",
  "Naturaleza": "Nature",
  "Comida": "Food",
  "Símbolos": "Symbols",

  // Asistente y ajustes
  "Estudios": "Studies",
  "Escritura": "Writing",
  "Funciones": "Features",
  "Universidad": "University",
  "Instituto": "High school",
  "Por libre": "Self-study",
  "Vista por asignatura y periodo": "View by subject and period",
  "Marcar notas y carpetas": "Mark notes and folders",
  "Agrupar notas por tema": "Group notes by topic",
  "Esquema": "Outline",
  "Mapa de los apartados de una nota": "Map of a note's sections",
  "Convertir apuntes en PDF a notas": "Turn PDF handouts into notes",
  "Apariencia": "Appearance",
  "Claro": "Light",
  "Oscuro": "Dark",
  "Sistema": "System",
  "Idioma": "Language",
  "Configurar la bóveda": "Set up the vault",
  "Configura «{nombre}»": "Set up “{nombre}”",
  "¿Qué estudias?": "What do you study?",
  "Solo cambia cómo se llaman los periodos de cada asignatura.": "It only changes what each subject's periods are called.",
  "Tus asignaturas": "Your subjects",
  "Detectadas en tus carpetas. Los cambios se guardan al momento y no mueven ninguna nota. Los {periodos} y sus fechas se editan en el inicio de cada asignatura.": "Detected from your folders. Changes are saved right away and no notes are moved. Edit the {periodos} and their dates on each subject's page.",
  "Color de {nombre}": "Color of {nombre}",
  "Añadir": "Add",
  "Cómo quieres leer y escribir": "How do you want to read and write?",
  "Limpia, sin remates": "Clean, sans-serif",
  "Para lecturas largas": "For long reading",
  "Tamaño": "Size",
  "Ancho de línea": "Line width",
  "Ciclo de Krebs": "Krebs cycle",
  "Oxida el acetil-CoA a CO₂ y genera poder reductor (NADH y FADH₂) para la cadena respiratoria.": "It oxidizes acetyl-CoA to CO₂ and produces reducing power (NADH and FADH₂) for the respiratory chain.",
  "Qué quieres ver": "What do you want to see?",
  "Desactivar algo solo lo oculta: no borra datos y puedes recuperarlo en Ajustes.": "Turning something off only hides it: no data is deleted and you can bring it back in Settings.",
  "Omitir": "Skip",
  "Atrás": "Back",
  "Guardar": "Save",
  "Siguiente": "Next",
  "Empezar": "Start",

  // Esquema
  "(sin título)": "(untitled)",
  "Esquema · {nombre}": "Outline · {nombre}",
  "Acercar": "Zoom in",
  "Alejar": "Zoom out",
  "Ajustar a la vista": "Fit to view",
  "Expandir todo": "Expand all",
  "Contraer ramas": "Collapse branches",
  "Cerrar (Esc)": "Close (Esc)",
  "Cerrar esquema": "Close outline",
  "Doble clic en un nodo para ir a ese apartado · arrastra para mover · rueda para hacer zoom": "Double-click a node to jump to that section · drag to pan · scroll to zoom",
  "Esta nota no tiene apartados todavía: añade títulos con ## o ### para ver el esquema.": "This note has no sections yet: add headings with ## or ### to see the outline.",

  // Errores de Rust
  "{fichero} no válido: {error}": "Invalid {fichero}: {error}",
  "No se pudo guardar {fichero}: {error}": "Could not save {fichero}: {error}",
  "Falta la cabecera {nombre}": "Missing header {nombre}",
  "El archivo no existe": "The file does not exist",
  "Nombre no válido": "Invalid name",
  "Cabecera mal codificada": "Badly encoded header",
  "Formato no soportado": "Unsupported format",
  "No es una carpeta": "Not a folder",
  "Ruta fuera del vault": "Path outside the vault",
  "Ruta no válida": "Invalid path",
  "Ya existe": "Already exists",
  "No es un archivo .md": "Not a .md file",
  "No se puede renombrar la carpeta raíz": "The root folder cannot be renamed",
  "Ya existe un elemento con ese nombre": "An item with that name already exists",
  "No se puede mover la carpeta raíz": "The root folder cannot be moved",
  "El destino no es una carpeta": "The destination is not a folder",
  "No se puede mover una carpeta dentro de sí misma": "A folder cannot be moved into itself",
  "Ya existe un elemento con ese nombre en el destino": "An item with that name already exists in the destination",
  "No se puede eliminar la carpeta raíz": "The root folder cannot be deleted",
  "La nota no es un archivo": "The note is not a file",
  "No es una imagen": "Not an image",
  "pánico en pdf-extract": "pdf-extract crashed",
  "pánico en pdfium": "pdfium crashed",
  "El PDF no contiene texto (¿es un escaneo?)": "The PDF has no text (is it a scan?)",
  "No hay vault abierto": "No vault is open",
  "Las asignaturas cambiaron fuera de Nuedu; revisa y repite el cambio": "Subjects changed outside Nuedu; review them and redo the change",
  "No se pueden vigilar los cambios externos: {error}": "Cannot watch for external changes: {error}",
  "No se puede leer favorites.json: los favoritos no se guardan": "Cannot read favorites.json: favorites are not being saved",
  "Se esperaban bytes": "Expected bytes",
  "El archivo no es un PDF": "The file is not a PDF",
  "No implementado": "Not implemented yet",
  "Aún no disponible": "Not available yet",
  "Herramientas locales": "Local tools",
  "Solo se descarga por https": "Downloads are https only",
  "Descarga cancelada": "Download cancelled",
  "La descarga supera el tamaño máximo": "The download exceeds the maximum size",
  "El fichero descargado no coincide con el esperado": "The downloaded file does not match the expected one",
  "No se pudo descargar: {error}": "Could not download: {error}",
};

/** La base y un módulo por función; `i18n.test.mjs` comprueba que no se contradigan. */
export const modules = [base, estudio, esquema, articulos, archivos, escritorio, ocr, plugins, buscadores, interfaz, semantica, lienzo, tex, reconocer, medios];
export const en: Record<string, string> = Object.assign({}, ...modules);
