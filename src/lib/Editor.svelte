<script lang="ts">
  import { onMount, untrack } from "svelte";
  import { EditorView, keymap, drawSelection } from "@codemirror/view";
  import { Compartment, EditorState } from "@codemirror/state";
  import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
  import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
  import { autocompletion } from "@codemirror/autocomplete";
  import { syntaxHighlighting, HighlightStyle } from "@codemirror/language";
  import { tags } from "@lezer/highlight";
  import { closeSearchPanel } from "@codemirror/search";
  import { i18n, t } from "./i18n.svelte";
  import { isDark } from "./theme.svelte";
  import { livePreview } from "./livePreview";
  import { blocks } from "./blocks";
  import { editorKeymap } from "./editorCommands";
  import { editorEnv, tableTab } from "./tables";
  import { fmEnd, frontmatterField } from "./fmfield";
  import { readProps } from "./frontmatter";
  import { imageUrl, resolveImagePath } from "./images";
  import { openUrl } from "@tauri-apps/plugin-opener";
  import { emojiCompletion } from "./emojis";
  import { external, repaint } from "./external";
  import { editorMenu } from "./menu";
  import { ws } from "./workspace.svelte";
  import { searchExt } from "./search";
  import { isNote, kindOf } from "./fileKinds";
  import { abrirEnlace } from "./features/archivos";


  let { id, doc }: { id: number; doc: string } = $props();
  let host: HTMLDivElement;
  let view: EditorView | undefined;
  let shown = 0;


  const style = HighlightStyle.define([
    { tag: tags.strong, fontWeight: "700" },
    { tag: tags.emphasis, fontStyle: "italic" },
    { tag: tags.strikethrough, textDecoration: "line-through" },
    { tag: tags.monospace, fontFamily: "ui-monospace, monospace", background: "var(--code-bg)" },
    { tag: tags.heading, fontWeight: "700" },
  ]);


  // `fuente: serif|display` en el frontmatter manda sobre el valor de la bóveda (--note-font)
  const NOTE_FONTS: Record<string, string> = {
    serif: "'Source Serif 4 Variable', Georgia, serif; --note-opsz: normal",
    display: "'Inter Variable'; --note-opsz: 'opsz' 32",
  };
  const noteFont = EditorView.editorAttributes.compute(["doc"], (state): Record<string, string> => {
    const font = NOTE_FONTS[readProps(state.sliceDoc(0, fmEnd(state))).fuente];
    return font ? { style: `--note-font: ${font}` } : {};
  });


  function envFor(tabId: number) {
    const path = () => ws.byId(tabId)?.path ?? "";
    return editorEnv.of({
      path,
      image: (src) => {
        // `?v=`: un lienzo o imagen guardado de nuevo no sale de la caché.
        const file = resolveImagePath(src, path());
        const version = file && ws.nodesByPath.get(file)?.modified;
        return version ? `${imageUrl(src, path())}?v=${version}` : imageUrl(src, path());
      },
      file: (src) => resolveImagePath(src.split(/[?#]/)[0], path()),
      open: (url) => {
        if (/^(https?|mailto):/i.test(url)) {
          void ws.run(() => openUrl(url));
          return;
        }
        const [src, hash] = url.split("#");
        const file = src ? resolveImagePath(src, path()) : null;
        if (file && (isNote(file) || ws.nodesByPath.has(file))) void abrirEnlace(file, hash);
        else if (src) ws.fail(t("El archivo no existe"));
      },
    });
  }


  // Lo que depende del idioma o del tema y no puede ser una variable CSS
  const prefs = new Compartment();
  const prefsExt = () => [
    EditorView.darkTheme.of(isDark()),
    // Claves de CodeMirror -> texto del panel de búsqueda
    EditorState.phrases.of({
      Find: t("Buscar"),
      Replace: t("Reemplazar"),
      next: t("siguiente"),
      previous: t("anterior"),
      all: t("todas"),
      "match case": t("mayús/minús"),
      regexp: t("regex"),
      "by word": t("palabra completa"),
      replace: t("reemplazar"),
      "replace all": t("reemplazar todo"),
      close: t("cerrar"),
      "Go to line": t("Ir a la línea"),
      go: t("ir"),
      "current match": t("coincidencia actual"),
      "on line": t("en la línea"),
      "replaced match on line $": t("coincidencia reemplazada en la línea $"),
      "replaced $ matches": t("$ coincidencias reemplazadas"),
    }),
  ];
  const repaintView = () => view?.dispatch({ effects: [prefs.reconfigure(prefsExt()), repaint.of(null)] });


  const theme = EditorView.theme(
    {
      "&": { height: "100%", background: "transparent", color: "var(--text)" },
      "&.cm-focused": { outline: "none" },
      ".cm-scroller": {
        fontFamily: 'var(--note-font, "Inter Variable"), system-ui, sans-serif, "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji"',
        fontVariationSettings: "var(--note-opsz, 'opsz' 32)",
        lineHeight: "1.7",
        overflow: "auto",
        minWidth: "0",
      },
      ".cm-content": {
        maxWidth: "var(--note-width, 780px)",
        minWidth: "0",
        margin: "0 auto",
        padding: "20px clamp(12px, 3vw, 24px) 28px",
        caretColor: "var(--strong)",
        fontSize: "var(--note-size, 15px)",
      },
      ".cm-cursor": { borderLeftColor: "var(--strong)" },
      "&.cm-focused .cm-selectionBackground, .cm-selectionBackground": { background: "var(--selection)" },
      ".cm-h1": { fontSize: "2em" },
      ".cm-h2": { fontSize: "1.6em" },
      ".cm-h3": { fontSize: "1.3em" },
      ".cm-bullet": { display: "inline-block", width: "1.5em", textIndent: "0", color: "var(--muted)" },
      ".cm-fm-hidden": { height: "0" },
      ".cm-fm-raw": { fontFamily: "ui-monospace, monospace", fontSize: "13px", color: "var(--muted)" },
      ".cm-quote": { borderLeft: "3px solid var(--line)", paddingLeft: "14px", color: "var(--quote)" },
      ".cm-hr": { display: "inline-block", width: "100%", verticalAlign: "middle", borderTop: "1px solid var(--line)" },
      ".cm-link": { color: "var(--link)", textDecoration: "underline", cursor: "pointer" },
      ".cm-checkbox": { width: "1em", height: "1em", margin: "0 .5em 0 0", verticalAlign: "-0.12em", accentColor: "var(--accent)", cursor: "pointer" },
      ".cm-img": { display: "inline-block", maxWidth: "100%", verticalAlign: "bottom", textIndent: "0", cursor: "pointer" },
      ".cm-file": { verticalAlign: "bottom", textIndent: "0" },
      ".cm-img img": { maxWidth: "100%", height: "auto", borderRadius: "6px" },
      ".cm-media": { display: "inline-flex", flexDirection: "column", alignItems: "flex-start", gap: "4px", maxWidth: "100%", verticalAlign: "bottom", textIndent: "0" },
      ".cm-media video, .cm-media audio": { maxWidth: "100%", borderRadius: "6px" },
      ".cm-pdf": { display: "inline-block", maxWidth: "100%", verticalAlign: "bottom", textIndent: "0" },
      ".cm-pdf > button:first-child:not(.btn)": { display: "block", maxWidth: "100%", padding: "0", border: "1px solid var(--border)", background: "#fff", cursor: "pointer" },
      ".cm-pdf canvas": { display: "block", maxWidth: "100%", height: "auto" },
      ".cm-img-error, .cm-chart-error": { color: "var(--danger-text)" },
      ".cm-chart": { padding: "8px 0", textAlign: "center", cursor: "pointer" },
      ".cm-chart svg": { maxWidth: "100%", height: "auto" },
      ".cm-math-inline": { display: "inline-block", verticalAlign: "middle", color: "var(--formula)" },
      ".cm-math-display": { overflowX: "auto", maxWidth: "100%", padding: "8px 0", textAlign: "center" },
      ".cm-math-display .katex-display": { margin: "0" },
      ".cm-math-error": { color: "var(--danger-text)" },
      ".cm-math .katex": { fontSize: "1.05em" },
      ".cm-math-display .katex": { whiteSpace: "normal" },
      ".cm-tooltip": { background: "var(--popup)", border: "1px solid var(--border)", borderRadius: "8px", overflow: "hidden" },
      ".cm-tooltip-autocomplete ul li": { padding: "3px 10px" },
      ".cm-tooltip-autocomplete ul li[aria-selected]": { background: "var(--accent)", color: "var(--on-accent)" },
      ".cm-completionDetail": { fontStyle: "normal", marginLeft: "1em", fontSize: "1.25em" },
    }
  );


  function makeState(tabId: number, text: string) {
    const state = EditorState.create({
      doc: text,
      extensions: [
        envFor(tabId),
        prefs.of(prefsExt()),
        noteFont,
        drawSelection(),
        history(),
        searchExt,
        keymap.of([...editorKeymap, { key: "Tab", run: tableTab }, ...defaultKeymap, ...historyKeymap]),
        markdown({ base: markdownLanguage }),
        autocompletion({ override: [emojiCompletion], icons: false }),
        syntaxHighlighting(style),
        livePreview,
        blocks((message) => (ws.status = message)),
        frontmatterField,
        theme,
        EditorView.lineWrapping,
        EditorView.domEventHandlers({
          contextmenu(event, v) {
            event.preventDefault();
            const src = (event.target as HTMLElement).closest<HTMLElement>(".cm-img")?.dataset.src;
            const viewer = src ? [{ label: t("Abrir en el visor"), action: () => v.state.facet(editorEnv).open(src) }, { separator: true }] : [];
            ws.showMenu(event, [...viewer, ...editorMenu(v)]);
            return true;
          },
        }),
        EditorView.updateListener.of((u) => {
          if (u.docChanged && !u.transactions.some((tr) => tr.annotation(external))) {
            ws.setContent(tabId, u.state.doc.toString());
          }
        }),
      ],
    });
    // Cursor tras el frontmatter
    return state.update({ selection: { anchor: fmEnd(state) } }).state;
  }


  const remember = () => {
    if (view && ws.byId(shown)) ws.editorStates.set(shown, view.state);
  };


  onMount(() => {
    shown = id;
    view = new EditorView({
      state: ws.editorStates.get(id) ?? makeState(id, untrack(() => doc)),
      parent: host,
    });
    ws.view = view;
    repaintView(); // un estado guardado puede ser de otro tema o idioma
    document.fonts?.ready.then(() => view?.requestMeasure());
    return () => {
      remember();
      view?.destroy();
      ws.view = null;
    };
  });


  $effect(() => {
    const next = id;
    if (!view || next === shown) return;
    remember();
    view.setState(ws.editorStates.get(next) ?? makeState(next, untrack(() => doc)));
    shown = next;
    untrack(repaintView);
  });


  const imageVersions = $derived([...ws.nodesByPath.values()].filter((n) => kindOf(n.path) === "image").map((n) => n.modified).join());
  $effect(() => {
    void imageVersions;
    untrack(() => view?.dispatch({ effects: repaint.of(null) }));
  });


  // Al cambiar de tema o idioma se redibuja lo abierto sin perder el historial
  let lastLang = i18n.lang;
  $effect(() => {
    const lang = i18n.lang;
    isDark();
    untrack(() => {
      // El panel de búsqueda abierto no relee sus textos
      if (view && lang !== lastLang) closeSearchPanel(view);
      lastLang = lang;
      repaintView();
    });
  });
</script>


<div bind:this={host} class="host"></div>


<style>
  .host { height: 100%; min-width: 0; }
</style>