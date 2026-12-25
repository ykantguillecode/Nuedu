<script lang="ts">
  import { onMount, untrack } from "svelte";
  import { EditorView, keymap, drawSelection } from "@codemirror/view";
  import { EditorState } from "@codemirror/state";
  import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
  import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
  import { autocompletion } from "@codemirror/autocomplete";
  import { syntaxHighlighting, HighlightStyle } from "@codemirror/language";
  import { tags as t } from "@lezer/highlight";
  import { livePreview } from "./livePreview";
  import { blocks } from "./blocks";
  import { editorKeymap } from "./editorCommands";
  import { editorEnv, tableTab } from "./tables";
  import { fmEnd, frontmatterField } from "./fmfield";
  import { readProps } from "./frontmatter";
  import { imageUrl, resolveImagePath } from "./images";
  import { openUrl } from "@tauri-apps/plugin-opener";
  import { emojiCompletion } from "./emojis";
  import { external } from "./external";
  import { editorMenu } from "./menu";
  import { ws } from "./workspace.svelte";
  import { searchExt } from "./search";


  let { id, doc }: { id: number; doc: string } = $props();
  let host: HTMLDivElement;
  let view: EditorView | undefined;
  let shown = 0;


  const style = HighlightStyle.define([
    { tag: t.strong, fontWeight: "700" },
    { tag: t.emphasis, fontStyle: "italic" },
    { tag: t.strikethrough, textDecoration: "line-through" },
    { tag: t.monospace, fontFamily: "ui-monospace, monospace", background: "#2a2a2a" },
    { tag: t.heading, fontWeight: "700" },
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
      image: (src) => imageUrl(src, path()),
      open: (url) => {
        if (/^(https?|mailto):/i.test(url)) {
          void ws.run(() => openUrl(url));
          return;
        }
        const file = resolveImagePath(url.split("#")[0], path());
        if (file?.toLowerCase().endsWith(".md")) void ws.open(file);
      },
    });
  }


  const theme = EditorView.theme(
    {
      "&": { height: "100%", background: "transparent", color: "#cccccc" },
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
        caretColor: "#ffffff",
        fontSize: "var(--note-size, 15px)",
      },
      ".cm-cursor": { borderLeftColor: "#ffffff" },
      "&.cm-focused .cm-selectionBackground, .cm-selectionBackground": { background: "#264f78" },
      ".cm-h1": { fontSize: "2em" },
      ".cm-h2": { fontSize: "1.6em" },
      ".cm-h3": { fontSize: "1.3em" },
      ".cm-bullet": { display: "inline-block", width: "1.5em", textIndent: "0", color: "#8b8b8b" },
      ".cm-fm-hidden": { height: "0" },
      ".cm-fm-raw": { fontFamily: "ui-monospace, monospace", fontSize: "13px", color: "#8b8b8b" },
      ".cm-quote": { borderLeft: "3px solid #3a3a3a", paddingLeft: "14px", color: "#a8a8a8" },
      ".cm-hr": { display: "inline-block", width: "100%", verticalAlign: "middle", borderTop: "1px solid #3a3a3a" },
      ".cm-link": { color: "#4ba3e3", textDecoration: "underline", cursor: "pointer" },
      ".cm-checkbox": { width: "1em", height: "1em", margin: "0 .5em 0 0", verticalAlign: "-0.12em", accentColor: "#0078d4", cursor: "pointer" },
      ".cm-img": { display: "inline-block", maxWidth: "100%", verticalAlign: "bottom", textIndent: "0", cursor: "pointer" },
      ".cm-img img": { maxWidth: "100%", height: "auto", borderRadius: "6px" },
      ".cm-img-error, .cm-chart-error": { color: "#f48771" },
      ".cm-chart": { padding: "8px 0", textAlign: "center", cursor: "pointer" },
      ".cm-chart svg": { maxWidth: "100%", height: "auto" },
      ".cm-math-inline": { display: "inline-block", verticalAlign: "middle", color: "#e5e5e5" },
      ".cm-math-display": { overflowX: "auto", maxWidth: "100%", padding: "8px 0", textAlign: "center" },
      ".cm-math-display .katex-display": { margin: "0" },
      ".cm-math-error": { color: "#f48771" },
      ".cm-math .katex": { fontSize: "1.05em" },
      ".cm-math-display .katex": { whiteSpace: "normal" },
      ".cm-tooltip": { background: "#252526", border: "1px solid #2b2b2b", borderRadius: "8px", overflow: "hidden" },
      ".cm-tooltip-autocomplete ul li": { padding: "3px 10px" },
      ".cm-tooltip-autocomplete ul li[aria-selected]": { background: "#0078d4", color: "#ffffff" },
      ".cm-completionDetail": { fontStyle: "normal", marginLeft: "1em", fontSize: "1.25em" },
    },
    { dark: true }
  );


  function makeState(tabId: number, text: string) {
    const state = EditorState.create({
      doc: text,
      extensions: [
        envFor(tabId),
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
            ws.showMenu(event, editorMenu(v));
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
  });
</script>


<div bind:this={host} class="host"></div>


<style>
  .host { height: 100%; min-width: 0; }
</style>