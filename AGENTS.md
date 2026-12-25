# Nuedu: guía para agentes

## Qué es
App de escritorio para estudiantes (Tauri 2 + Svelte 5 + CodeMirror 6, licencia GPL-3.0-or-later). Notas Markdown en una bóveda local (una carpeta). Asignaturas y parciales en `.nuedu/subjects.json`, con el frontmatter `asignatura:` y `parcial:` como prioridad sobre las carpetas. Sin nube.

## Dónde vive cada cosa
- `src/routes/`: pantalla principal y layout.
- `src/lib/`: editor (`Editor.svelte`, `blocks.ts`, `tables.ts`, `livePreview.ts`), exportación (`pdf.ts`, `exportHtml.ts`, `chart.ts`).
- `src/lib/workspace/` y `workspace.svelte.ts`: estado de la aplicación.
- `src/lib/api.ts`: único punto de contacto con los comandos de Tauri.
- `src-tauri/src/lib.rs`: comandos Tauri finos (`#[tauri::command(async)]`), vigilancia de la carpeta y sesión. Los comandos se registran en `generate_handler!`.
- `crates/nuedu-core`: lógica de bóveda sin Tauri (vault, index, frontmatter, subjects, config).
- `crates/nuedu-pdf`: extracción de texto de PDF.
- `docs/PARIDAD.md`: comparativa con Notion y Obsidian y plan de paridad.

## Reparto de modelos
- Opus: planificación, consejo y decisiones de diseño.
- Sonnet: escritura de código.
- Haiku: tareas ligeras (búsquedas, revisiones simples, formateo).

## Flujo de trabajo
- Una rama por cambio. Se integra en `main` con merge.
- Antes de dar un cambio por terminado: `npm run check`, `npm test`, `npm run build`, `cargo test --workspace` y `cargo clippy --workspace --all-targets`.
- La UI y los comentarios van en español.
- `nuedu-core` no depende de Tauri. La lógica nueva va en el crate y `src-tauri` solo la expone.
- Sin funciones en la nube. No añadir dependencias sin justificarlas.
- Código mínimo: no añadir abstracciones ni opciones que nadie ha pedido.
- Versión en `[workspace.package]` de `Cargo.toml` y en `package.json`; deben coincidir.
