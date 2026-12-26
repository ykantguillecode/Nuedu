import type { Command, EditorView, KeyBinding } from "@codemirror/view";
import { t } from "./i18n.svelte";

function replaceSelection(view: EditorView, text: string, selectFrom: number, selectTo = selectFrom) {
  const { from, to } = view.state.selection.main;
  view.dispatch({
    changes: { from, to, insert: text },
    selection: { anchor: from + selectFrom, head: from + selectTo },
    scrollIntoView: true,
  });
  view.focus();
}

function wrap(view: EditorView, marker: string) {
  const { from, to } = view.state.selection.main;
  const selected = view.state.sliceDoc(from, to);
  const text = selected ? `${marker}${selected}${marker}` : marker + marker;
  const cursor = selected ? marker.length : marker.length;
  replaceSelection(view, text, cursor, selected ? cursor + selected.length : cursor);
}

export const bold: Command = (view) => { wrap(view, "**"); return true; };
export const italic: Command = (view) => { wrap(view, "*"); return true; };
export const strikethrough: Command = (view) => { wrap(view, "~~"); return true; };
export const inlineCode: Command = (view) => { wrap(view, "`"); return true; };

function selectedLines(view: EditorView, update: (line: string, index: number) => string) {
  const { from, to } = view.state.selection.main;
  const first = view.state.doc.lineAt(from).number;
  const lastLine = view.state.doc.lineAt(to);
  const last = !view.state.selection.main.empty && to === lastLine.from && lastLine.number > first
    ? lastLine.number - 1
    : lastLine.number;
  const changes = [];
  for (let number = first; number <= last; number++) {
    const line = view.state.doc.line(number);
    const text = update(line.text, number - first);
    if (text !== line.text) changes.push({ from: line.from, to: line.to, insert: text });
  }
  if (changes.length) view.dispatch({ changes, scrollIntoView: true });
  view.focus();
  return true;
}

const LIST = /^(?:[-+*]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/;
function toggleList(view: EditorView, kind: "bullet" | "numbered" | "task") {
  const selection = view.state.selection.main;
  const first = view.state.doc.lineAt(selection.from).number;
  const lastLine = view.state.doc.lineAt(selection.to);
  const last = !selection.empty && selection.to === lastLine.from && lastLine.number > first ? lastLine.number - 1 : lastLine.number;
  const selected = Array.from({ length: last - first + 1 }, (_, i) => view.state.doc.line(first + i).text);
  const isTarget = (line: string) => {
    const content = line.replace(/^\s*/, "");
    if (kind === "task") return /^[-+*]\s+\[[ xX]\]\s+/.test(content);
    if (kind === "numbered") return /^\d+[.)]\s+/.test(content);
    return /^[-+*]\s+(?!\[[ xX]\]\s+)/.test(content);
  };
  const allMarked = selected.some((line) => line.trim()) && selected.filter((line) => line.trim()).every(isTarget);
  const prefix: (index: number) => string = kind === "bullet" ? () => "- " : kind === "task" ? () => "- [ ] " : (i) => `${i + 1}. `;
  return selectedLines(view, (line, index) => {
    if (!line.trim()) return line;
    const indent = line.match(/^\s*/)?.[0] ?? "";
    const content = line.slice(indent.length);
    const existing = content.match(LIST);
    const body = existing ? content.slice(existing[0].length) : content;
    return `${indent}${allMarked ? "" : prefix(index)}${body}`;
  });
}

export const bulletList: Command = (view) => toggleList(view, "bullet");
export const numberedList: Command = (view) => toggleList(view, "numbered");
export const taskList: Command = (view) => toggleList(view, "task");

export const quote: Command = (view) => selectedLines(view, (line) => {
  const indent = line.match(/^\s*/)?.[0] ?? "";
  const text = line.slice(indent.length);
  return `${indent}${text.startsWith("> ") ? text.slice(2) : `> ${text}`}`;
});

export function heading(level: number): Command {
  return (view) => selectedLines(view, (line) => {
    const indent = line.match(/^\s*/)?.[0] ?? "";
    const text = line.slice(indent.length);
    const existing = text.match(/^#{1,6}\s+/)?.[0];
    const prefix = existing === `${"#".repeat(level)} ` ? "" : `${"#".repeat(level)} `;
    return `${indent}${prefix}${existing ? text.slice(existing.length) : text}`;
  });
}

export const codeBlock: Command = (view) => {
  const { from, to } = view.state.selection.main;
  const selected = view.state.sliceDoc(from, to);
  const longest = Math.max(0, ...[...selected.matchAll(/`+/g)].map((m) => m[0].length));
  const fence = "`".repeat(Math.max(3, longest + 1));
  if (selected) {
    const text = `${fence}\n${selected}\n${fence}`;
    replaceSelection(view, text, fence.length + 1, fence.length + 1 + selected.length);
  } else {
    const text = `${fence}\n\n${fence}`;
    replaceSelection(view, text, fence.length + 1);
  }
  return true;
};

function insertTemplate(view: EditorView, make: (selected: string) => { text: string; selectFrom: number; selectTo: number }) {
  const selected = view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to);
  const result = make(selected);
  replaceSelection(view, result.text, result.selectFrom, result.selectTo);
  return true;
}

export const link: Command = (view) => insertTemplate(view, (selected) => {
  const label = selected || t("texto del enlace");
  const url = "url";
  const text = `[${label}](${url})`;
  return { text, selectFrom: label.length + 3, selectTo: label.length + 3 + url.length };
});

export const image: Command = (view) => insertTemplate(view, (selected) => {
  const alt = selected || t("descripción");
  const url = t("ruta/de/imagen.png");
  const text = `![${alt}](${url})`;
  return { text, selectFrom: alt.length + 4, selectTo: alt.length + 4 + url.length };
});

export const inlineMath: Command = (view) => { wrap(view, "$"); return true; };
export const displayMath: Command = (view) => insertTemplate(view, (selected) => {
  const body = selected || "\\int_0^1 x^2 \\, dx";
  const text = `$$\n${body}\n$$`;
  return { text, selectFrom: 3, selectTo: 3 + body.length };
});

export const editorKeymap: KeyBinding[] = [
  { key: "Mod-b", run: bold },
  { key: "Mod-i", run: italic },
  { key: "Mod-Shift-x", run: strikethrough },
  { key: "Mod-Shift-8", run: bulletList },
  { key: "Mod-Shift-7", run: numberedList },
  { key: "Mod-Shift-9", run: taskList },
  { key: "Mod-Shift-.", run: quote },
  { key: "Mod-Alt-1", run: heading(1) },
  { key: "Mod-Alt-2", run: heading(2) },
  { key: "Mod-Alt-3", run: heading(3) },
  { key: "Mod-Alt-c", run: codeBlock },
  { key: "Mod-k", run: link },
  { key: "Mod-Alt-i", run: image },
  { key: "Mod-Alt-m", run: inlineMath },
];
