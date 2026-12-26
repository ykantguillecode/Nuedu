// El Node de la distribución puede venir sin soporte TypeScript: los tests transpilan con `typescript`.
// También resuelve imports sin extensión y compila las runas de los `.svelte.ts`.
import { registerHooks } from "node:module";
import { existsSync, readFileSync } from "node:fs";
import ts from "typescript";
import { compileModule } from "svelte/compiler";

registerHooks({
  resolve(spec, context, next) {
    if (/^\.\.?\//.test(spec) && context.parentURL?.includes("/src/lib/") && !/\.(ts|mjs|js)$/.test(spec)
      && existsSync(new URL(spec + ".ts", context.parentURL))) return next(spec + ".ts", context);
    return next(spec, context);
  },
  load(url, context, next) {
    if (!url.endsWith(".ts")) return next(url, context);
    let source = ts.transpileModule(readFileSync(new URL(url), "utf8"), {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ESNext },
    }).outputText;
    if (url.endsWith(".svelte.ts")) source = compileModule(source, { generate: "client" }).js.code;
    return { format: "module", source, shortCircuit: true };
  },
});
