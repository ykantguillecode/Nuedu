# Nuedu

> **Markdown notes for students, organised by subject and exam, stored as plain files on your disk.**

**[⬇ Download the latest release](https://github.com/ykantguillecode/Nuedu/releases/latest)** · Alpha. Linux, Windows and macOS; only Linux is used daily.

<p align="center"><img src="docs/screenshot.png" alt="Nuedu showing a note with a formula, a table and a chart" width="800"></p>

Aplicación de escritorio para estudiantes: organiza los apuntes por asignatura y parcial, y los escribe en Markdown. Todo se guarda en una carpeta de tu disco. No hay cuenta, ni sincronización, ni nube.

Las funciones descritas aquí son las de la rama actual; la última versión publicada puede no tenerlas todas.

Versión 1.0.0-alpha.6 · GPL-3.0-or-later

## Qué es

- Una **bóveda** es una carpeta normal con archivos `.md`. Nuedu no usa un formato propio.
- Cada asignatura puede tener **parciales** (o trimestres o temas, según tus estudios).
- Lo que Nuedu añade a una nota (asignatura, parcial, fuente) va en el frontmatter YAML.

## Funciones

**Asignaturas y parciales.** Vista de asignaturas con su ficha (profesor, créditos, cuatrimestre, descripción) y sus parciales con fecha. La asignatura de una nota sale de su frontmatter y, si falta, de su carpeta. Renombrar una asignatura guarda el nombre anterior como alias y no reescribe las notas.

**Asistente de configuración.** Se abre si la bóveda no tiene `.nuedu/config.json`. Cuatro pasos: estudios (Universidad, Instituto o Por libre), asignaturas detectadas, escritura (Inter Display o serif, tamaño y ancho) y funciones. Después todo se cambia en Ajustes (Archivo > Ajustes o Ctrl+,), donde están también la integración con el sistema, los plugins y los atajos; cada cambio se aplica al momento. Desactivar una función oculta su botón, atajo y menú; no borra datos.

**Ventana y menús.** Barra de título propia con los menús Archivo, Edición, Insertar, Formato, Estudio, Ver y Ayuda (F10 o Alt). En macOS se mantienen los botones nativos.

**Apariencia e idioma.** Tema claro, oscuro o el del sistema (por defecto, y cambia en vivo). Interfaz en español de España o en inglés; por defecto, español si el sistema está en español e inglés en los demás casos. Se eligen en Ajustes > General, en el menú Ver o en el primer paso del asistente, se aplican sin reiniciar y son preferencias de la aplicación, no de la bóveda. Los datos (claves del frontmatter, bloques `grafica`, `.nuedu`) no se traducen. El PDF y el HTML exportados son siempre claros y usan el idioma elegido.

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
- Esquema: mapa mental de la nota con tres niveles de detalle, exportable como SVG o insertable en la nota.
- Búsqueda dentro de la nota y en toda la bóveda. La de la bóveda ignora acentos y pone primero las coincidencias de título.

**Estudiar.**
- Tarjetas sacadas de tus apuntes (`pregunta :: respuesta`, definiciones, listas, tablas, fórmulas, negritas), sin IA ni red, con repaso espaciado. Las tarjetas malas se descartan.
- Simulacros de examen (test, verdadero o falso, respuesta corta y desarrollo), con reloj y penalización. Cerrar a mitad pierde el intento.
- Cuenta atrás hasta el próximo parcial en la barra de estado.

**Artículos y archivos.**
- Guardar un artículo por DOI o PubMed como nota, con autores, revista y resumen.
- La bóveda muestra todos los archivos: visor de PDF, imágenes, audio y vídeo, con marcas de tiempo en la nota. Los demás se abren con la aplicación del sistema.

**OCR de una zona.** «Capturar texto de la pantalla» reconoce una región y deja guardarla como nota. En Linux usa el portal de capturas y `tesseract` (con `tesseract-ocr-spa` para los acentos); en Windows y macOS, el OCR del sistema.

**Búsqueda por significado y etiquetas.** Con un modelo de unos 268 MB que se descarga desde Ajustes > Herramientas locales, la búsqueda añade notas parecidas y las propiedades sugieren etiquetas. Todo se calcula en el equipo.

**Vídeo, audio y PDF en las notas.** `![](clase.mp4)` muestra un reproductor (admite `|300` y `#t=`) y `![](tema.pdf#page=3)` la página del PDF.

**Lienzo.** «Insertar lienzo» abre una hoja para dibujar a mano, con lápiz, borrador, selección y zoom; se guarda como SVG en `adjuntos/`. La presión del lápiz está sin probar con hardware.

**Del lienzo a la nota.** De la selección (o de todo el lienzo):
- «Crear gráfica» convierte ejes y curvas dibujados en un bloque `grafica`, solo con geometría. Si no reconoce los ejes, se marca su zona con un rectángulo.
- «Pasar a texto» usa un modelo de visión que ya tengas en este equipo (API compatible con OpenAI, por ejemplo Ollama), solo en `localhost`; Nuedu no lo instala. Sin él usa el OCR, que lee mal la letra a mano. Aún no se ha probado con ningún modelo real.

El resultado se revisa antes de guardarlo como nota o añadirlo a la abierta.

**LaTeX.** Los `.tex` se compilan a PDF con Tectonic (se puede descargar desde Ajustes) o `latexmk`. En Linux la compilación va dentro de `bubblewrap` (necesario) y solo ve la carpeta del documento y sus subcarpetas; las rutas `../` fuera de ella fallan. En Windows y macOS no hay aislamiento: compila solo documentos de confianza.

**Plugins.** Se instalan desde una carpeta, corren aislados y sin red, y piden permisos. Véase [docs/PLUGINS.md](docs/PLUGINS.md).

**Importar y exportar.**
- Importar PDF: crea una nota por archivo. Usa pdf-extract y, si falla, libpdfium. No hace OCR, así que un PDF escaneado da error.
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
    ├── repaso.json      progreso de las tarjetas
    ├── examenes.json    historial de simulacros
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

## Red

Nuedu no sincroniza ni envía telemetría. «Guardar artículo» consulta doi.org y PubMed al pulsar «Buscar». El modelo de búsqueda (huggingface.co) y Tectonic (GitHub) se descargan solo al pedirlo, y Tectonic baja paquetes al compilar por primera vez. El modelo de visión solo puede estar en este equipo. Las imágenes remotas que pongas en una nota se cargan de su servidor.

## Integración con el sistema

Desde **Ajustes > Integración** se instalan, sin administrador y de forma reversible, los menús y asociaciones de tu plataforma: lanzador y enlaces `nuedu://`, menús de Dolphin, Nautilus y Nemo, y el buscador de KRunner en Linux; menú del Explorador en Windows; atajo global en Windows y macOS. El nombre del guion de Nautilus y de la entrada del Explorador es siempre «Guardar en Nuedu», aunque la app esté en inglés: cambiarlo con el idioma dejaría huérfano el ya instalado.

Búsqueda desde el sistema (a partir de 3 letras, hasta 8 resultados, en la última bóveda abierta):

- **KDE:** KRunner, al activarlo en Ajustes. Reinicia KRunner para que aparezca.
- **GNOME:** solo con los paquetes deb y rpm, que instalan el proveedor para todo el sistema; la AppImage no puede.
- **Windows y macOS:** no hay proveedor propio; depende de que el índice del sistema cubra tus `.md`.

Línea de órdenes:

```
nuedu [archivo…]              abre archivos
nuedu --guardar <archivo…>    guarda copias en la bóveda
nuedu --guardar-seleccion     crea una nota con el texto seleccionado (o copiado)
nuedu --ocr                   captura texto de la pantalla
nuedu --sin-plugins           arranca con los plugins desactivados
```

## Atajos

| Acción | Atajo |
|---|---|
| Menús | F10 o Alt |
| Nueva nota / ajustes | Ctrl+N / Ctrl+, |
| Buscar en la bóveda | Ctrl+Mayús+F |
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
- `src-tauri/`: comandos Tauri finos, vigilancia de la carpeta, sesión e integración con el escritorio. Incluye `libs/libpdfium.so`.
- `crates/nuedu-core/`: lógica de bóveda sin Tauri (vault, index, frontmatter, subjects, config, tarjetas, repaso y exámenes).
- `crates/nuedu-pdf/`: texto y visor de PDF.
- `crates/nuedu-papers/`: DOI y PubMed.
- `crates/nuedu-ocr/`: captura, OCR y modelo de visión local.
- `crates/nuedu-semantica/`: búsqueda por significado y etiquetas.
- `crates/nuedu-tinta/`: trazo del lienzo.
- `crates/nuedu-tex/`: compilación de LaTeX.
- `crates/nuedu-descarga/`: descargas verificadas.
- `packaging/linux/`: ficheros que instalan deb y rpm.
- [docs/PARIDAD.md](docs/PARIDAD.md): comparativa con Notion y Obsidian y plan de paridad.

## Limitaciones

- El uso diario solo se ha probado en Linux. El código específico de Windows y macOS (integración, OCR, atajo global) está sin probar en equipos reales.
- El buscador de GNOME y los menús de Nautilus y Nemo están sin probar en esos escritorios.
- No hay sincronización, y no está prevista.
- Las tarjetas salen de reglas sobre el texto: algunas serán malas.
- La reproducción de vídeo y audio en Linux depende de los códecs de GStreamer instalados.

## Licencia

GPL-3.0-or-later. Véase [LICENSE](LICENSE).
