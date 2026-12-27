# Nuedu

> **Markdown notes for students, organised by subject and exam, stored as plain files on your disk.**

**[⬇ Download the latest release](https://github.com/ykantguillecode/Nuedu/releases/latest)** · Alpha. Linux, Windows and macOS; only Linux is used daily.

<p align="center"><img src="docs/screenshot.png" alt="Nuedu showing a note with a formula, a table and a chart" width="800"></p>

Aplicación de escritorio para estudiantes: organiza los apuntes por asignatura y parcial, y los escribe en Markdown. Todo se guarda en una carpeta de tu disco. No hay cuenta, ni sincronización, ni nube.

Versión 1.0.0-alpha.4 · GPL-3.0-or-later

## Qué es

- Una **bóveda** es una carpeta normal con archivos `.md`. Nuedu no usa un formato propio.
- Cada asignatura puede tener **parciales** (o trimestres o temas, según tus estudios).
- Lo que Nuedu añade a una nota (asignatura, parcial, fuente) va en el frontmatter YAML.

## Funciones

**Asignaturas y parciales.** Vista de asignaturas con su ficha (profesor, créditos, cuatrimestre, descripción) y sus parciales con fecha. La asignatura de una nota sale de su frontmatter y, si falta, de su carpeta. Renombrar una asignatura guarda el nombre anterior como alias y no reescribe las notas.

**Asistente de configuración.** Se abre si la bóveda no tiene `.nuedu/config.json` y se puede reabrir desde Ajustes. Cuatro pasos: estudios (Universidad, Instituto o Por libre), asignaturas detectadas, escritura (Inter Display o serif, tamaño y ancho) y funciones. Desactivar una función oculta su botón, atajo y menú; no borra datos.

**Apariencia e idioma.** Tema claro, oscuro o el del sistema (por defecto, y cambia en vivo). Interfaz en español de España o en inglés; por defecto, español si el sistema está en español e inglés en los demás casos. Se eligen en Ajustes (o en el primer paso del asistente), se aplican sin reiniciar y son preferencias de la aplicación, no de la bóveda. Los datos (claves del frontmatter, bloques `grafica`, `.nuedu`) no se traducen. El PDF y el HTML exportados son siempre claros y usan el idioma elegido.

**Editor.**
- Vista previa en línea: los marcadores se ocultan fuera de la línea del cursor.
- Tablas editables en la propia vista, con anchos guardados en `<!-- cols: ... -->`.
- Fórmulas LaTeX con KaTeX: `$...$` en línea y `$$...$$` en bloque.
- Imágenes: `![texto|300](adjuntos/foto.png)`, donde el número es el ancho en píxeles. Las imágenes pegadas se guardan en `adjuntos/`.
- Gráficas con un bloque `grafica`:

  ```grafica
  tipo: barras
  titulo: Notas
  x: P1, P2, P3
  Media: 6, 7.5, 8
  ```

  `tipo` admite `barras`, `linea` o `puntos`. `x` son las etiquetas y cada línea restante es una serie. Si la sintaxis falla, el bloque muestra el error.
- Fuente serif por nota con `fuente: serif` en el frontmatter, o por defecto en la bóveda.
- Esquema: mapa mental con los encabezados de la nota.
- Búsqueda dentro de la nota y en toda la bóveda.

**Importar y exportar.**
- Importar PDF: crea una nota por archivo. Usa pdf-extract y, si falla, libpdfium. Un PDF escaneado da error, porque no hay OCR.
- Exportar nota (o carpeta, a PDF) a PDF con Inter y fórmulas incluidas, a HTML autocontenido o a Markdown.

## Dónde se guardan los datos

```
mi-bóveda/
├── Biología/            carpeta = asignatura (mientras no exista subjects.json)
│   ├── P1/              subcarpeta = parcial
│   ├── adjuntos/        imágenes pegadas
│   └── Tema 1.md
└── .nuedu/
    ├── config.json      ajustes de la bóveda (asistente)
    ├── subjects.json    asignaturas y parciales
    ├── favorites.json   favoritos
    └── workspace.json   sesión: pestañas y disposición
```

Frontmatter de una nota (todo opcional):

```yaml
---
asignatura: Genética
parcial: P1
fuente: serif
etiquetas: [herencia, mendel]
---
```

- `asignatura: ninguna` deja la nota fuera de las asignaturas. Si la asignatura del frontmatter no coincide con la de la carpeta, el parcial de la carpeta se ignora.
- `subjects.json` se escribe al editar las asignaturas por primera vez. Sin él, las asignaturas se derivan de las carpetas de primer nivel. Si el fichero está corrupto, la app da error y no lo sobrescribe.
- Los ficheros se escriben de forma atómica. Las carpetas `.orbitrs` y `.rsmd` de versiones anteriores se migran a `.nuedu`.

## Atajos

| Acción | Atajo |
|---|---|
| Guardar / cerrar pestaña | Ctrl+S / Ctrl+W |
| Abrir carpeta | Ctrl+O |
| Barra lateral | Ctrl+\\ |
| Cambiar de pestaña | Ctrl+Tab, Ctrl+Mayús+Tab |
| Buscar en la nota | Ctrl+F o Ctrl+H |
| Propiedades / esquema | Ctrl+Alt+B / Ctrl+M |
| Negrita, cursiva, tachado | Ctrl+B, Ctrl+I, Ctrl+Mayús+X |
| Títulos 1-3 | Ctrl+Alt+1, 2, 3 |
| Viñetas, numerada, tareas | Ctrl+Mayús+8, 7, 9 |
| Cita / bloque de código | Ctrl+Mayús+. / Ctrl+Alt+C |
| Enlace / imagen / fórmula en línea | Ctrl+K / Ctrl+Alt+I / Ctrl+Alt+M |

## Requisitos y desarrollo

Necesitas Node.js con npm, Rust con edición 2024 (1.85 o posterior) y las dependencias de sistema de Tauri 2 para tu plataforma. El repositorio no fija versiones de Node.

```bash
npm install
npm run tauri dev          # aplicación con recarga en caliente
npm run tauri build        # paquete de distribución
npm run check              # svelte-check
npm test                   # tests del frontend
npm run build              # solo frontend (salida en build/)
cargo test --workspace
cargo clippy --workspace --all-targets
```

## Estructura

- `src/`: frontend en Svelte 5 y SvelteKit. `lib/workspace/` tiene el estado por módulos y `lib/api.ts` es el único puente con Tauri.
- `src-tauri/`: comandos Tauri finos, vigilancia de la carpeta y sesión. Incluye `libs/libpdfium.so`.
- `crates/nuedu-core/`: lógica de bóveda sin Tauri (vault, index, frontmatter, subjects, config).
- `crates/nuedu-pdf/`: extracción de texto de PDF.
- [docs/PARIDAD.md](docs/PARIDAD.md): comparativa con Notion y Obsidian y plan de paridad.

## Limitaciones

- El uso diario solo se ha probado en Linux. El instalador de Windows pasa los tests en CI, pero nadie ha probado la interfaz en un Windows real.
- No hay OCR ni sincronización, y no están previstos.

## Licencia

GPL-3.0-or-later. Véase [LICENSE](LICENSE).
