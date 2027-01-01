// Bloques renderizados del editor: tablas, fórmulas, imágenes y gráficas ```grafica.
// Los bloques solo se recalculan al cambiar documento o árbol; mover el cursor solo
// rehace las decoraciones si cambia qué bloque está revelado.
import { Decoration, EditorView, WidgetType, type DecorationSet } from "@codemirror/view";
import { StateField, type EditorState, type Range } from "@codemirror/state";
import { ensureSyntaxTree, syntaxTree } from "@codemirror/language";
import { TableWidget, editorEnv, tableTheme } from "./tables";
import { COLS_RE } from "./tableModel";
import { MathWidget, findMath } from "./mathPreview";
import { fmEnd } from "./fmfield";
import { chartSvg } from "./chart";
import { convertFileSrc } from "@tauri-apps/api/core";
import { api } from "./api";
import { archivos } from "./api/archivos";
import { repaint } from "./external";
import { t, tError } from "./i18n.svelte";
import { isDark } from "./theme.svelte";
import { look } from "./look";
import { PATHS } from "./Icon.svelte";
import { ICONS, anchor, embedKind, kindOf, srcName } from "./fileKinds";

type Block = { from: number; to: number; deco: Decoration; byLine: boolean };

/** Al hacer clic, coloca el cursor en el bloque para mostrar su Markdown. */
function revealOnClick(view: EditorView, dom: HTMLElement, offset = 0) {
  dom.addEventListener("mousedown", (e) => {
    e.preventDefault();
    if (e.button !== 0) return; // el menú contextual necesita que el bloque siga ahí
    view.dispatch({ selection: { anchor: view.posAtDOM(dom) + offset }, scrollIntoView: true });
    view.focus();
  });
}

/** Última imagen pulsada: el primer clic de un doble clic ya la cambió por su Markdown. */
let pressed: { src: string; x: number; y: number; at: number } | null = null;

/** Segundo clic del doble: al visor la imagen del primero, caiga donde caiga (el texto u otra imagen). */
function openPressed(e: MouseEvent, view: EditorView) {
  if (e.button !== 0 || e.detail !== 2 || !pressed || e.timeStamp - pressed.at > 600 || Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) > 8) return false;
  e.preventDefault();
  view.state.facet(editorEnv).open(pressed.src);
  pressed = null;
  return true;
}
const openOnDoubleClick = EditorView.domEventHandlers({ mousedown: openPressed });

/** PDF, vídeo, audio… enlazado como imagen: un botón que lo abre. */
class FileWidget extends WidgetType {
  readonly look = look();
  constructor(readonly src: string, readonly alt: string) { super(); }
  eq(o: FileWidget) { return o.look === this.look && o.src === this.src && o.alt === this.alt; }
  toDOM(view: EditorView) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "btn cm-file";
    const label = srcName(this.src);
    const path = PATHS[ICONS[kindOf(label)]];
    button.innerHTML = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="${path}"/></svg>`;
    button.append(this.alt || label);
    button.addEventListener("mousedown", (e) => e.preventDefault());
    button.addEventListener("click", () => view.state.facet(editorEnv).open(this.src));
    return button;
  }
  ignoreEvent() { return true; }
}

/** Si el medio no se puede mostrar, queda el botón que lo abre. */
function asFile(view: EditorView, wrap: HTMLElement, src: string, alt: string) {
  wrap.replaceChildren(new FileWidget(src, alt).toDOM(view));
  view.requestMeasure();
}

// shortcut: CodeMirror destruye lo que sale de pantalla (y la línea con el cursor), así que la
// reproducción se corta; si molesta, sacar el reproductor a un panel fuera del editor.
class MediaWidget extends WidgetType {
  readonly look = look();
  constructor(readonly src: string, readonly alt: string, readonly width: number, readonly video: boolean, readonly note: string) { super(); }
  eq(o: MediaWidget) { return o.look === this.look && o.src === this.src && o.alt === this.alt && o.width === this.width && o.note === this.note; }
  toDOM(view: EditorView) {
    const env = view.state.facet(editorEnv);
    const wrap = document.createElement("span");
    wrap.className = "cm-media";
    const player = document.createElement(this.video ? "video" : "audio");
    player.controls = true;
    player.preload = "metadata";
    player.setAttribute("aria-label", this.alt || srcName(this.src));
    if (this.width) player.style.width = `${this.width}px`;
    player.onloadedmetadata = () => {
      const start = anchor(this.src, "t");
      if (start) player.currentTime = start;
      view.requestMeasure();
    };
    const fail = () => asFile(view, wrap, this.src, this.alt);
    player.onerror = fail;
    const path = env.file(this.src)!;
    // En Linux, un servidor local; en el resto, el protocolo `asset`.
    archivos.mediaUrl(path).then((url) => (player.src = url ?? convertFileSrc(path)), fail);
    const open = document.createElement("button");
    open.type = "button";
    open.className = "btn cm-file";
    open.textContent = t("Abrir en pestaña");
    open.addEventListener("mousedown", (e) => e.preventDefault());
    open.addEventListener("click", () => { player.pause(); env.open(this.src); });
    wrap.append(player, open);
    return wrap;
  }
  destroy(dom: HTMLElement) { dom.querySelector<HTMLMediaElement>("video, audio")?.pause(); }
  ignoreEvent() { return true; }
}

class PdfWidget extends WidgetType {
  readonly look = look();
  constructor(readonly src: string, readonly alt: string, readonly width: number, readonly note: string) { super(); }
  eq(o: PdfWidget) { return o.look === this.look && o.src === this.src && o.alt === this.alt && o.width === this.width && o.note === this.note; }
  toDOM(view: EditorView) {
    const env = view.state.facet(editorEnv);
    const wrap = document.createElement("span");
    wrap.className = "cm-pdf";
    const button = document.createElement("button");
    button.type = "button";
    button.title = this.alt || srcName(this.src);
    button.setAttribute("aria-label", button.title);
    button.addEventListener("mousedown", (e) => e.preventDefault());
    button.addEventListener("click", () => env.open(this.src));
    const canvas = document.createElement("canvas");
    const width = this.width || 480;
    canvas.style.width = `${width}px`;
    button.append(canvas);
    wrap.append(button);
    const page = Math.max(1, Math.floor(anchor(this.src, "page") ?? 1));
    archivos.pdfPage(env.file(this.src)!, page - 1, Math.round(width * devicePixelRatio)).then((data) => {
      const [w, h] = new Uint32Array(data, 0, 2);
      canvas.width = w;
      canvas.height = h;
      canvas.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(data, 8), w, h), 0, 0);
      view.requestMeasure();
    }).catch(() => asFile(view, wrap, this.src, this.alt));
    return wrap;
  }
  ignoreEvent() { return true; }
}

class ImageWidget extends WidgetType {
  readonly look = look();
  constructor(readonly src: string, readonly url: string, readonly alt: string, readonly width: number, readonly note: string) { super(); }
  eq(o: ImageWidget) { return o.look === this.look && o.src === this.src && o.url === this.url && o.alt === this.alt && o.width === this.width && o.note === this.note; }
  toDOM(view: EditorView) {
    const wrap = document.createElement("span");
    wrap.className = "cm-img";
    wrap.dataset.src = this.src;
    wrap.addEventListener("mousedown", (e) => {
      if (e.button !== 0) return;
      if (openPressed(e, view)) e.stopImmediatePropagation();
      else if (e.ctrlKey || e.metaKey) {
        e.stopImmediatePropagation();
        e.preventDefault();
        view.state.facet(editorEnv).open(this.src);
      } else pressed = { src: this.src, x: e.clientX, y: e.clientY, at: e.timeStamp };
    });
    const img = document.createElement("img");
    img.alt = this.alt;
    if (this.width) img.width = this.width;
    img.onload = () => {
      // Un SVG sin tamaño propio se queda en 0.
      if (img.isConnected && !img.clientWidth) img.width = 480;
      view.requestMeasure();
    };
    img.onerror = () => {
      wrap.classList.add("cm-img-error");
      wrap.textContent = t("No se puede mostrar la imagen: {src}", { src: this.src });
      view.requestMeasure();
    };
    img.src = this.url;
    wrap.append(img);
    revealOnClick(view, wrap);
    return wrap;
  }
  // El menú contextual sí llega al editor: ofrece «Abrir en el visor».
  ignoreEvent(e: Event) { return e.type !== "contextmenu"; }
}

class ChartWidget extends WidgetType {
  readonly look = look();
  constructor(readonly src: string, readonly codeAt: number) { super(); }
  eq(o: ChartWidget) { return o.look === this.look && o.src === this.src && o.codeAt === this.codeAt; }
  get estimatedHeight() { return 340; }
  toDOM(view: EditorView) {
    const d = document.createElement("div");
    d.className = "cm-chart";
    try {
      d.innerHTML = chartSvg(this.src, isDark()); // chartSvg escapa el texto
    } catch (e) {
      d.classList.add("cm-chart-error");
      d.textContent = t("Gráfica no válida: {error}", { error: e instanceof Error ? e.message : String(e) });
    }
    revealOnClick(view, d, this.codeAt);
    return d;
  }
  ignoreEvent() { return true; }
}

function scan(state: EditorState, budget: number): Block[] {
  const { doc } = state;
  const env = state.facet(editorEnv);
  const note = env.path();
  const bodyStart = fmEnd(state);
  const out: Block[] = [];
  const skip: { from: number; to: number }[] = []; // código y tablas: sin fórmulas
  const block = (from: number, to: number, widget: WidgetType) =>
    out.push({ from, to, deco: Decoration.replace({ widget, block: true }), byLine: false });

  const tree = (budget ? ensureSyntaxTree(state, doc.length, budget) : null) ?? syntaxTree(state);
  tree.iterate({
    enter(node) {
      const name = node.name;
      if (name === "Table") {
        skip.push({ from: node.from, to: node.to });
        const line = doc.lineAt(node.from);
        if (line.from !== node.from) return false;
        let from = node.from;
        if (line.number > 1) {
          const prev = doc.line(line.number - 1);
          if (COLS_RE.test(prev.text)) from = prev.from;
        }
        block(from, node.to, new TableWidget(state.sliceDoc(from, node.to)));
        return false;
      }
      if (name === "FencedCode") {
        skip.push({ from: node.from, to: node.to });
        const info = node.node.getChild("CodeInfo");
        // Sin cerrar no se dibuja: aún se está escribiendo
        if (!info || state.sliceDoc(info.from, info.to).trim() !== "grafica" || node.node.getChildren("CodeMark").length < 2) return false;
        const line = doc.lineAt(node.from);
        if (state.sliceDoc(line.from, node.from).trim()) return false;
        const code = node.node.getChildren("CodeText").map((c) => state.sliceDoc(c.from, c.to)).join("\n");
        const to = doc.lineAt(node.to).to;
        block(line.from, to, new ChartWidget(code, Math.min(line.length + 1, to - line.from)));
        return false;
      }
      if (name === "InlineCode" || name === "CodeBlock") {
        skip.push({ from: node.from, to: node.to });
        return false;
      }
      if (name === "Image") {
        const url = node.node.getChild("URL");
        if (!url) return false;
        const text = state.sliceDoc(node.from, node.to);
        const alt = text.slice(2, text.indexOf("]"));
        const size = /^(.*)\|(\d+)$/.exec(alt);
        const src = state.sliceDoc(url.from, url.to).replace(/^<|>$/g, "");
        const local = !/^[a-z][a-z0-9+.-]+:/i.test(src);
        const kind = local ? embedKind(src) : "image";
        const label = size ? size[1] : alt;
        const width = size ? Number(size[2]) : 0;
        const widget = kind === "image" ? new ImageWidget(src, env.image(src), label, width, note)
          : kind === "video" || kind === "audio" ? new MediaWidget(src, label, width, kind === "video", note)
          : kind === "pdf" ? new PdfWidget(src, label, width, note)
          : new FileWidget(src, label);
        out.push({ from: node.from, to: node.to, deco: Decoration.replace({ widget }), byLine: true });
        return false;
      }
    },
  });

  if (bodyStart < doc.length) {
    const first = doc.lineAt(bodyStart);
    const overlaps = (from: number, to: number) => skip.some((r) => from < r.to && to > r.from);
    for (const f of findMath(doc.iterLines(first.number), first.from, overlaps)) {
      const deco = Decoration.replace({ widget: new MathWidget(f.tex, f.display), block: f.display });
      out.push({ from: f.from, to: f.to, deco, byLine: true });
    }
  }
  return out.filter((b) => b.from >= bodyStart);
}

/** Índices de los bloques que la selección obliga a mostrar como Markdown. */
function revealed(state: EditorState, blocks: Block[]): string {
  const ranges = state.selection.ranges.map((r) => {
    const a = state.doc.lineAt(r.from), z = state.doc.lineAt(r.to);
    // Selección grande (p. ej. Ctrl+A): solo cuenta el cursor
    const big = z.number - a.number > 50;
    const from = big ? r.head : r.from, to = big ? r.head : r.to;
    return { from, to, lineFrom: state.doc.lineAt(from).from, lineTo: state.doc.lineAt(to).to };
  });
  const out: number[] = [];
  blocks.forEach((b, i) => {
    if (ranges.some((r) => (b.byLine ? r.lineFrom <= b.to && r.lineTo >= b.from : r.from <= b.to && r.to >= b.from))) out.push(i);
  });
  return out.join(",");
}

type Value = { blocks: Block[]; key: string; deco: DecorationSet };

function decorate(blocks: Block[], key: string): Value {
  const hidden = new Set(key ? key.split(",").map(Number) : []);
  const ranges: Range<Decoration>[] = [];
  blocks.forEach((b, i) => { if (!hidden.has(i)) ranges.push(b.deco.range(b.from, b.to)); });
  return { blocks, key, deco: Decoration.set(ranges, true) };
}

function build(state: EditorState, budget = 0): Value {
  const found = scan(state, budget);
  return decorate(found, revealed(state, found));
}

const field = StateField.define<Value>({
  create: (state) => build(state, 50),
  update(value, tr) {
    if (tr.docChanged || syntaxTree(tr.state) !== syntaxTree(tr.startState) || tr.effects.some((e) => e.is(repaint))) return build(tr.state);
    if (!tr.selection) return value;
    const key = revealed(tr.state, value.blocks);
    return key === value.key ? value : decorate(value.blocks, key);
  },
  provide: (f) => EditorView.decorations.from(f, (v) => v.deco),
});

/** Inserta imágenes (rutas relativas a la nota) en el cursor, cada una en su línea. */
export function insertImages(view: EditorView, paths: string[]) {
  if (!paths.length) return;
  const pos = view.state.selection.main.from;
  const prefix = pos > view.state.doc.lineAt(pos).from ? "\n" : "";
  const md = paths.map((p) => `![](${p.replace(/[%\s()<>#?]/g, (c) => encodeURIComponent(c).replace("(", "%28").replace(")", "%29"))})\n`);
  view.dispatch(view.state.replaceSelection(prefix + md.join("")), { scrollIntoView: true });
}

async function saveImages(view: EditorView, files: File[], report: (message: string) => void) {
  const path = view.state.facet(editorEnv).path;
  const note = path();
  try {
    const saved: string[] = [];
    for (const file of files) {
      saved.push(await api.saveAttachment(note, file.name || `${t("imagen")}.png`, new Uint8Array(await file.arrayBuffer())));
    }
    // La nota pudo cambiar mientras se guardaba
    if (view.dom.isConnected && view.state.facet(editorEnv).path() === note) insertImages(view, saved);
    else report(t("Imagen guardada en adjuntos/, sin insertar: cambiaste de nota"));
  } catch (e) {
    report(t("No se pudo guardar la imagen: {error}", { error: tError(e) }));
  }
}

export function blocks(report: (message: string) => void) {
  return [
    field,
    tableTheme,
    openOnDoubleClick,
    EditorView.domEventHandlers({
      // Soltar archivos del sistema lo gestiona Tauri (no llega como evento DOM)
      paste(event, view) {
        const data = event.clipboardData;
        const files = [...(data?.files ?? [])].filter((f) => f.type.startsWith("image/"));
        if (!files.length || data?.getData("text/plain")) return false;
        event.preventDefault();
        void saveImages(view, files, report);
        return true;
      },
    }),
  ];
}
