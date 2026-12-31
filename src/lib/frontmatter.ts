const FM_RE = /^\uFEFF?---[ \t]*\r?\n(?:[\s\S]*?\r?\n)?---[ \t]*(?:\r?\n|$)/;

export function splitFm(md: string): { lines: string[] | null; bodyStart: number } {
  const m = FM_RE.exec(md);
  if (!m) return { lines: null, bodyStart: 0 };
  const inner = m[0].replace(/^\uFEFF?---[ \t]*\r?\n/, "").replace(/(?:\r?\n)?---[ \t]*(?:\r?\n)?$/, "");
  return { lines: inner === "" ? [] : inner.split(/\r?\n/), bodyStart: m[0].length };
}

const unquote = (s: string) => {
  const t = s.trim();
  if (t.length >= 2 && t.startsWith('"') && t.endsWith('"')) {
    try { return JSON.parse(t) as string; } catch { return t.slice(1, -1); }
  }
  if (t.length >= 2 && t.startsWith("'") && t.endsWith("'")) return t.slice(1, -1);
  return t;
};
const quote = (s: string) => (/[:#\[\]{},"'&*!|>%@`]/.test(s) || s !== s.trim() ? JSON.stringify(s) : s);
const find = (lines: string[], key: string) => lines.findIndex((l) => l.startsWith(key + ":"));

export type Props = {
  fecha: string; etiquetas: string[]; icono: string;
  asignatura: string; parcial: string; fuente: string;
};

export function readProps(md: string): Props {
  const lines = splitFm(md).lines ?? [];
  const get = (key: string) => {
    const i = find(lines, key);
    return i >= 0 ? unquote(lines[i].slice(key.length + 1)) : "";
  };
  const ti = find(lines, "etiquetas");
  let etiquetas: string[] = [];
  if (ti >= 0) {
    const val = lines[ti].slice(10).trim();
    if (val.startsWith("[")) etiquetas = val.replace(/^\[|\]$/g, "").split(",").map((x) => unquote(x)).filter(Boolean);
    else if (val) etiquetas = val.split(",").map((x) => unquote(x)).filter(Boolean);
    else {
      for (let j = ti + 1; j < lines.length && /^\s*-\s+/.test(lines[j]); j++) {
        etiquetas.push(unquote(lines[j].replace(/^\s*-\s+/, "")));
      }
    }
  }
  return {
    fecha: get("fecha"), etiquetas, icono: get("icono"),
    asignatura: get("asignatura"), parcial: get("parcial"), fuente: get("fuente"),
  };
}

export function editFm(md: string, key: string, value: string | string[] | null) {
  const { lines, bodyStart } = splitFm(md);
  const next = [...(lines ?? [])];
  const fmt = (v: string | string[]) => (Array.isArray(v) ? `[${v.map(quote).join(", ")}]` : quote(v));
  const empty = value === null || (Array.isArray(value) ? value.length === 0 : value === "");
  const added = empty ? [] : [`${key}: ${fmt(value as string | string[])}`];
  const i = find(next, key);
  if (i >= 0) {
    let j = i + 1;
    while (j < next.length && /^(\s+\S|\s*-\s)/.test(next[j])) j++;
    next.splice(i, j - i, ...added);
  } else {
    next.push(...added);
  }
  const eol = md.includes("\r\n") ? "\r\n" : "\n";
  const bom = md.startsWith("\uFEFF") ? "\uFEFF" : "";
  const block = bom + (next.length ? ["---", ...next, "---", ""].join(eol) : "");
  if (md.slice(0, bodyStart) === block) return null;
  return { to: bodyStart, insert: block };
}