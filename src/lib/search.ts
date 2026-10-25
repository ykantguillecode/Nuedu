import { EditorState } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { search, searchKeymap, highlightSelectionMatches, openSearchPanel } from "@codemirror/search";

export const searchExt = [
  search({ top: true }),
  highlightSelectionMatches(),
  keymap.of([
    ...searchKeymap,
    { key: "Mod-h", run: openSearchPanel, scope: "editor search-panel", preventDefault: true },
  ]),
  EditorState.phrases.of({
    Find: "Buscar",
    Replace: "Reemplazar",
    next: "siguiente",
    previous: "anterior",
    all: "todas",
    "match case": "mayús/minús",
    regexp: "regex",
    "by word": "palabra completa",
    replace: "reemplazar",
    "replace all": "reemplazar todo",
    close: "cerrar",
  }),
  EditorView.theme(
    {
      ".cm-panels": { backgroundColor: "#252526", color: "#cccccc", borderColor: "#2b2b2b" },
      ".cm-panels.cm-panels-top": { borderBottom: "1px solid #2b2b2b" },
      ".cm-search": { padding: "8px 34px 8px 12px", fontSize: "12px", display: "flex", flexWrap: "wrap", alignItems: "center", gap: "4px 6px" },
      ".cm-search br": { display: "none" },
      ".cm-search label": { color: "#8b8b8b", display: "inline-flex", alignItems: "center", gap: "3px", margin: "0 6px 0 0" },
      ".cm-search .cm-textfield": {
        backgroundColor: "#1f1f1f", color: "#cccccc", border: "1px solid #3a3a3a",
        borderRadius: "5px", padding: "3px 8px", fontSize: "12px", margin: "0",
      },
      ".cm-search .cm-textfield:focus": { outline: "none", borderColor: "#0078d4" },
      ".cm-search .cm-button": {
        backgroundImage: "none", backgroundColor: "#26292d", color: "#cccccc",
        border: "1px solid #3a3a3a", borderRadius: "5px", padding: "3px 10px", fontSize: "12px",
        margin: "0", cursor: "pointer",
      },
      ".cm-search .cm-button:hover": { backgroundColor: "#33373c", color: "#ffffff" },
      ".cm-search [name=close]": { color: "#8b8b8b", cursor: "pointer", fontSize: "18px", top: "6px", right: "10px" },
      ".cm-search [name=close]:hover": { color: "#ffffff" },
      ".cm-searchMatch": { backgroundColor: "rgba(229, 162, 74, .28)", outline: "1px solid rgba(229, 162, 74, .45)", borderRadius: "2px" },
      ".cm-searchMatch.cm-searchMatch-selected": { backgroundColor: "rgba(0, 120, 212, .55)", outline: "1px solid #0078d4" },
      ".cm-selectionMatch": { backgroundColor: "rgba(255, 255, 255, .08)" },
    },
    { dark: true }
  ),
];