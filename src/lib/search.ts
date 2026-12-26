import { EditorView, keymap } from "@codemirror/view";
import { search, searchKeymap, highlightSelectionMatches, openSearchPanel } from "@codemirror/search";

export const searchExt = [
  search({ top: true }),
  highlightSelectionMatches(),
  keymap.of([
    ...searchKeymap,
    { key: "Mod-h", run: openSearchPanel, scope: "editor search-panel", preventDefault: true },
  ]),
  EditorView.theme(
    {
      ".cm-panels": { backgroundColor: "var(--popup)", color: "var(--text)", borderColor: "var(--border)" },
      ".cm-panels.cm-panels-top": { borderBottom: "1px solid var(--border)" },
      ".cm-search": { padding: "8px 34px 8px 12px", fontSize: "12px", display: "flex", flexWrap: "wrap", alignItems: "center", gap: "4px 6px" },
      ".cm-search br": { display: "none" },
      ".cm-search label": { color: "var(--muted)", display: "inline-flex", alignItems: "center", gap: "3px", margin: "0 6px 0 0" },
      ".cm-search .cm-textfield": {
        backgroundColor: "var(--field)", color: "var(--text)", border: "1px solid var(--line)",
        borderRadius: "5px", padding: "3px 8px", fontSize: "12px", margin: "0",
      },
      ".cm-search .cm-textfield:focus": { outline: "none", borderColor: "var(--accent)" },
      ".cm-search .cm-button": {
        backgroundImage: "none", backgroundColor: "var(--raised)", color: "var(--text)",
        border: "1px solid var(--line)", borderRadius: "5px", padding: "3px 10px", fontSize: "12px",
        margin: "0", cursor: "pointer",
      },
      ".cm-search .cm-button:hover": { backgroundColor: "var(--raised-hover)", color: "var(--strong)" },
      ".cm-search [name=close]": { color: "var(--muted)", cursor: "pointer", fontSize: "18px", top: "6px", right: "10px" },
      ".cm-search [name=close]:hover": { color: "var(--strong)" },
      ".cm-searchMatch": { backgroundColor: "var(--match)", outline: "1px solid var(--match-border)", borderRadius: "2px" },
      ".cm-searchMatch.cm-searchMatch-selected": { backgroundColor: "var(--match-selected)", outline: "1px solid var(--accent)" },
      ".cm-selectionMatch": { backgroundColor: "var(--selection-match)" },
    }
  ),
];