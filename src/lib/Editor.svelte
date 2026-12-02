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
  import { mathPreview } from "./mathPreview";
  import { editorKeymap } from "./editorCommands";
  import { tables, tableTab } from "./tables";
  import { frontmatterField } from "./fmfield";
  import { splitFm } from "./frontmatter";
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


  const theme = EditorView.theme(
    {
      "&": { height: "100%", background: "transparent", color: "#cccccc" },
      "&.cm-focused": { outline: "none" },
      ".cm-scroller": {
        fontFamily: '"Inter Variable", system-ui, sans-serif, "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji"',
        lineHeight: "1.7",
        overflow: "auto",
        minWidth: "0",
      },
      ".cm-content": {
        maxWidth: "780px",
        minWidth: "0",
        margin: "0 auto",
        padding: "20px clamp(12px, 3vw, 24px) 28px",
        caretColor: "#ffffff",
        fontSize: "15px",
      },
      ".cm-cursor": { borderLeftColor: "#ffffff" },
      "&.cm-focused .cm-selectionBackground, .cm-selectionBackground": { background: "#264f78" },
      ".cm-h1": { fontSize: "2em" },
      ".cm-h2": { fontSize: "1.6em" },
      ".cm-h3": { fontSize: "1.3em" },
      ".cm-bullet": { display: "inline-block", width: "1.5em", textIndent: "0", color: "#8b8b8b" },
      ".cm-fm-hidden": { height: "0" },
      ".cm-fm-raw": { fontFamily: "ui-monospace, monospace", fontSize: "13px", color: "#8b8b8b" },
      ".cm-table-raw": { fontFamily: "ui-monospace, monospace", fontSize: "13px" },
      ".cm-table-wrap": { margin: "10px 0", overflowX: "auto", cursor: "text", maxWidth: "100%" },
      ".cm-table": { borderCollapse: "collapse", minWidth: "50%" },
      ".cm-table th, .cm-table td": { border: "1px solid #3a3a3a", padding: "6px 12px" },
      ".cm-table th": { background: "#26292d", fontWeight: "600" },
      ".cm-table code": { background: "#2a2a2a", padding: "0 4px", borderRadius: "4px" },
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
    return EditorState.create({
      doc: text,
      selection: { anchor: splitFm(text).bodyStart },
      extensions: [
        drawSelection(),
        history(),
        searchExt,
        keymap.of([...editorKeymap, { key: "Tab", run: tableTab }, ...defaultKeymap, ...historyKeymap]),
        markdown({ base: markdownLanguage }),
        autocompletion({ override: [emojiCompletion], icons: false }),
        syntaxHighlighting(style),
        livePreview,
        mathPreview,
        tables,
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
    (window as any).cmv = view; // TEMPORAL: depuración, borrar después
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