// El Node de la distribución puede venir sin soporte TypeScript: los tests transpilan con `typescript`.
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
import ts from "typescript";

registerHooks({
  load(url, context, next) {
    if (!url.endsWith(".ts")) return next(url, context);
    const source = ts.transpileModule(readFileSync(new URL(url), "utf8"), {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ESNext },
    }).outputText;
    return { format: "module", source, shortCircuit: true };
  },
});
