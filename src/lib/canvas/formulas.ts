import katex from "katex";

/** Fórmulas `$…$` y `$$…$$` que KaTeX no entiende. Se avisa de ellas; no se quitan. */
export function formulasMalas(md: string): string[] {
  const malas: string[] = [];
  for (const [, bloque, linea] of md.matchAll(/\$\$([\s\S]+?)\$\$|(?<![\\$])\$([^$\n]+?)\$/g)) {
    try {
      katex.renderToString(bloque ?? linea, { displayMode: bloque !== undefined, throwOnError: true, strict: "ignore", output: "mathml" });
    } catch {
      malas.push((bloque ?? linea).trim());
    }
  }
  return malas;
}
