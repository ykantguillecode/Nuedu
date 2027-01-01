# Nuedu: guía para agentes

## Qué es
App de escritorio para estudiantes (Tauri 2 + Svelte 5 + CodeMirror 6, licencia GPL-3.0-or-later). Notas Markdown en una bóveda local (una carpeta). Asignaturas y parciales en `.nuedu/subjects.json`, con el frontmatter `asignatura:` y `parcial:` como prioridad sobre las carpetas. Sin nube.

## Dónde vive cada cosa
- `src/routes/`: pantalla principal y layout.
- `src/lib/`: editor (`Editor.svelte`, `blocks.ts`, `tables.ts`, `livePreview.ts`), exportación (`pdf.ts`, `exportHtml.ts`, `chart.ts`).
- `src/lib/workspace/` y `workspace.svelte.ts`: estado de la aplicación.
- `src/lib/api.ts` y `src/lib/api/`: único punto de contacto con los comandos de Tauri.
- `src/lib/features/`: acciones de menú por módulo; `src/lib/i18n/`: traducciones por módulo.
- `src/lib/` además: esquema (`outline.ts`, `outlineSvg.ts`), tarjetas y exámenes (`ReviewView`, `ExamView`), visor (`FileView`, `viewers/`), plugins (`plugins/`, ver `docs/PLUGINS.md`).
- `src-tauri/src/lib.rs`: comandos Tauri finos (`#[tauri::command(async)]`), vigilancia de la carpeta y sesión. Los comandos se registran en `generate_handler!`.
- `src-tauri/src/cmd/`: comandos por módulo. `entrada.rs` (argv, segunda instancia, `nuedu://`), `integracion/` (menús del sistema), `busqueda_dbus.rs` (KRunner y GNOME, `--servicio-busqueda`), `media.rs` (servidor local de vídeo y audio), `plugins.rs`.
- `crates/nuedu-core`: lógica de bóveda sin Tauri (vault, index, frontmatter, subjects, config, cards, review, exam).
- `crates/nuedu-pdf`: texto y visor de PDF.
- `crates/nuedu-papers` (DOI y PubMed) y `crates/nuedu-ocr` (captura, OCR y modelo de visión, solo en loopback).
- `crates/nuedu-semantica` (búsqueda por significado y etiquetas), `crates/nuedu-tinta` (trazo del lienzo, portado de Rnote), `crates/nuedu-tex` (LaTeX) y `crates/nuedu-descarga` (descargas con hash).
- Lienzo: `src/lib/canvas/` (editor, SVG, `boceto.ts` de boceto a gráfica). Reconocimiento: `features/reconocer.ts`, `cmd/reconocer.rs`. Multimedia en notas: `src/lib/blocks.ts`.
- `packaging/linux`: ficheros que instalan deb y rpm.
- `.github/workflows`: `ci.yml` (cada push y PR) y `release.yml` (etiquetas).
- `docs/PARIDAD.md`: comparativa con Notion y Obsidian y plan de paridad.

## Reparto de modelos
- Opus: planificación, consejo y decisiones de diseño.
- Sonnet: escritura de código.
- Haiku: tareas ligeras (búsquedas, revisiones simples, formateo).

## Flujo de trabajo
- Una rama por cambio. Se integra en `main` con merge.
- Antes de dar un cambio por terminado: `npm run check`, `npm test`, `npm run build`, `cargo test --workspace` y `cargo clippy --workspace --all-targets`.
- Los comentarios van en español. Todo texto de interfaz pasa por `t("texto en español")` y necesita su entrada en inglés en `src/lib/i18n.svelte.ts`; las claves de datos (frontmatter, `grafica`) no se traducen.
- Releases: subir una etiqueta `vX.Y.Z` lanza `.github/workflows/release.yml`.
- `nuedu-core` no depende de Tauri. La lógica nueva va en el crate y `src-tauri` solo la expone.
- Sin funciones en la nube. No añadir dependencias sin justificarlas.
- Código mínimo: no añadir abstracciones ni opciones que nadie ha pedido.
- Versión en `[workspace.package]` de `Cargo.toml` y en `package.json`; deben coincidir.
