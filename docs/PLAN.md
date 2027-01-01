# PLAN

## Decisiones y pruebas

### Semántica

Medido en este equipo con 16 notas en español y 18 consultas:

| Opción | Primera correcta | MRR | 16 notas | Consulta |
|---|---|---|---|---|
| blink-multilingual-64M (Rust puro) | 16/18 | 0,93 | 0,9 ms | <0,02 ms |
| e5-small int8 con ort (fastembed 9.0.0) | 11/18 | 0,77 | 89 ms | 3 ms |
| e5-small int8 con tract 0.23 | 10/18 | 0,75 | 2,5 s | 50 ms |
| potion-multilingual-128M | 7/18 | 0,55 | 1,2 ms | 0,02 ms |

- **Dependencia:** `model2vec-rs = { version = "0.6", default-features = false, features = ["local-only", "fancy-regex"] }`. Un binario mínimo ocupa 3,9 MB. No vi crates `-sys` ni `cc` en su árbol.
- **Memoria:** el pico al cargar es de unos 584 MB y la carga tarda 0,7-1,2 s. `quantize_int8()` no empeoró el acierto. No medí la memoria residente posterior.
- **Umbral:** 0,15, con 8 resultados como máximo. No separa del todo: «receta de tortilla» llegó a 0,19 y un acierto real bajó a 0,16. Por eso la sección va aparte y rotulada.
- **Modelo fijado:** revisión `6107aafa513a61d25f7604a2f392f1c0caeca0c9`, en `https://huggingface.co/minishlab/blink-multilingual-64M/resolve/<rev>/<fichero>`.
  - `model.safetensors`: 256000088 bytes, sha256 `e5709f744dde2ccdff6799e608308765cb55f7ca9287f33f38bfe2d4a965b3d0`
  - `tokenizer.json`: 11647800 bytes, sha256 `ef35c27d219591f17dede1e0c14f4c5b9ccf5240faad4b1bb24bcbf51470b97d`
  - `config.json`: 89 bytes; calcular el hash al implementar.
- **Troceado:** por encabezados y, dentro, por párrafos hasta unos 800 caracteres. Se antepone el título de la nota y se quita el frontmatter. La nota puntúa por su mejor trozo, que es el extracto mostrado.

### Lienzo

- **Presión:** en la rama principal de WebKit, `Source/WebKit/Shared/gtk/WebEventFactory.cpp` fija `.force = 0` y puntero de tipo ratón. Aquí hay instalada la 2.52.6; su fuente exacta no lo miré.
- **Salida:** `gtk` 0.18 ya es dependencia. `gdk::Event` tiene `axis(AxisUse::Pressure)` y `source_device()`, con orígenes `Pen` y `Eraser`.
- **Trazo:** `perfect-freehand` 1.2.3 (MIT, 112 KB sin comprimir). Evita escribir a mano el contorno de grosor variable.

### LaTeX

- **Comprobado con Tectonic** (compilación continua 0.17.0+20260731, no la release que se descargará): babel en español, amsmath, TikZ y referencias compilan. Los errores llevan número de línea.
- **Seguridad:** `--untrusted` desactivó `\write18`, pero **sigue leyendo rutas absolutas** (`\input{/etc/hostname}` funcionó). El PDF queda en local; conviene decirlo en la documentación.
- **Descartado `latex.js`** (0.13.2, 15 MB desempaquetado): no carga paquetes LaTeX reales, así que no cumple «documentos completos».

### Reconocimiento

- Ollama ofrece `qwen3-vl:4b-instruct` y `:2b-instruct` (3,3 y 1,9 GB) y `glm-ocr:q8_0` (1,8 GB). Por tamaño caben en 12 GB.
- Expectativa, **no medida**: útil como borrador con letra clara, con errores en subíndices, signos y letra ligada. En CPU, contar con minutos por página más que segundos. Siempre pasa por revisión.

## Fase 0. Base común (un programador, antes que nada)

Deja hechos todos los puntos compartidos para que las demás fases no se pisen.

- `crates/nuedu-descarga` (nuevo; `ureq` 3, ya usado en papers, y `sha2`): `pub fn descargar(url: &str, sha256: &str, destino: &Path, max: u64, progreso: &mut dyn FnMut(u64), cancelar: &AtomicBool) -> Result<(), String>`. Solo https, fichero temporal, comprobar el hash y renombrar.
- Crates vacíos `nuedu-semantica` y `nuedu-tex`. Dependencias en `src-tauri/Cargo.toml`.
- `src-tauri/src/cmd/{semantica,tex,reconocer}.rs` con los comandos de abajo devolviendo `Err("Aún no disponible")`, registrados en `cmd/mod.rs` y `generate_handler!`. Campos necesarios en `state.rs`.
- `src/lib/api/{semantica,tex,reconocer}.ts`, y módulos i18n vacíos `semantica`, `lienzo`, `tex`, `reconocer` y `medios`, registrados en `i18n.svelte.ts`.
- `fileKinds.ts`: tipo `tex` e icono.
- `FileView.svelte`: rama `tex` a `viewers/TexViewer.svelte`. Para `.svg`, leer con `api.read`; si contiene `data-nuedu-lienzo`, abrir `canvas/CanvasEditor.svelte`. **El lienzo no puede depender de `modified` en el `{#key}`**: cada guardado propio remontaría el editor.
- `SettingsDialog.svelte`: sección «Herramientas locales» con `settings/{Semantica,Latex,Vision}.svelte` vacíos.
- Tests: hash incorrecto no deja fichero; cancelar limpia el temporal; `fileKinds.test.mjs`.

## Fase A. Búsqueda semántica y etiquetas

**Ficheros:** `crates/nuedu-semantica/`, `crates/nuedu-core/src/index.rs`, `cmd/semantica.rs`, `api/semantica.ts`, `VaultPanel.svelte`, `NoteProperties.svelte`, `settings/Semantica.svelte`, `i18n/semantica.ts`.

- `index.rs`: `pub fn notas(v: &Vault) -> Vec<(PathBuf, SystemTime, u64)>`, reutilizando `entries` (omite ocultos y enlaces simbólicos).
- `Motor::cargar(dir: &Path) -> Result<Motor, String>`
- `Motor::buscar(&mut self, v: &Vault, q: &str, max: usize) -> Result<Vec<Parecida>, String>`. Revectoriza solo lo que cambió y olvida lo borrado.
- `Motor::etiquetas(&self, md: &str, existentes: &[String]) -> Vec<String>`, máximo 5:
  1. etiquetas de la bóveda parecidas a la nota;
  2. candidatos de título, encabezados, negritas y términos repetidos al menos dos veces, por similitud y con penalización de redundancia.
- Comandos: `semantica_estado`, `semantica_descargar`, `semantica_cancelar`, `semantica_borrar`, `search_semantica(query)`, `etiquetas_sugerir(path, contenido)`. El motor se carga en la primera búsqueda y se vacía en `semantica_borrar`. La caché se vacía al cambiar de bóveda.
- `VaultPanel`: pinta primero lo literal; después pide lo semántico y quita rutas repetidas. Respetar `requestId`. El modo etiquetas no cambia.
- `NoteProperties`: botón «Sugerir etiquetas», chips con «+» y «Añadir todas». Escribe solo con `ws.setProperty("etiquetas", [...actuales, nueva])`. Descartar si cambió la nota mientras se calculaba.
- Tests: troceado, caché invalidada y nota borrada, sin duplicar etiquetas manuales. Con modelo real, `#[ignore]`: CRISPR entre los tres primeros para «edición genética».

## Fase B. Multimedia en las notas

**Ficheros:** `blocks.ts`, `Editor.svelte`, `exportHtml.ts`, `pdfBlocks.ts`, `pdf.ts`, `workspace/imports.ts`, `i18n/medios.ts`.

- `blocks.ts`: `class MediaWidget` con `<video|audio controls preload="metadata">`. `src` de `archivos.mediaUrl(path)` o `convertFileSrc`. Admite `|300` y `#t=`. `eq` estable para no reiniciar al teclear, `requestMeasure` al cargar y botón «Abrir en pestaña». Si falla, vuelve a `FileWidget`.
- PDF: `class PdfWidget` con la página de `#page=N` (por defecto, la primera) mediante `archivos.pdfPage`; clic abre el visor. Revocar el blob en `destroy`.
- `EditorEnv` (definido en `tables.ts`) necesita resolver rutas: añadir `file(src): string | null`.
- Lienzos actualizados: `envFor().image` añade `?v=<modified>` a las imágenes de la bóveda e `ImageWidget.eq` compara la URL. Lanzar `repaint` al cambiar ese `modified`. Comprobar que `asset:` admite la query, como ya hace `ImageViewer` con `version`.
- Soltar vídeo o audio en una nota: copiar con `fileImport` e insertar `![](…)`.
- Exportar HTML y PDF: enlace con el nombre, no `<img>` roto ni vídeo en base64.
- Límite: CodeMirror destruye lo que sale de pantalla, así que el audio puede cortarse al desplazarse. Anotarlo con `shortcut:`.
- Tests: elección de widget por extensión, `|300`, `#page=`, exportación sin `<img src="x.mp4">`.

## Fase C. Lienzo

**Empezar por una prueba de presión con el Wacom integrado.** Si GDK no entrega presión, seguir con grosor fijo y avisar.

**Ficheros:** `src-tauri/src/presion.rs`, llamada en `lib.rs`, `src/lib/canvas/{model,svg}.ts`, `canvas/CanvasEditor.svelte`, `menu.ts`, `features/lienzo.ts`, `i18n/lienzo.ts`, `package.json`.

- `presion.rs` (Linux): dentro de `with_webview`, conectar los eventos de movimiento y botón, devolver siempre `Propagation::Proceed` y emitir `lapiz {presion, borrador}` solo al cambiar. En otros sistemas, usar `PointerEvent.pressure`.
- `model.ts`: `type Trazo = { puntos: [x, y, p][]; color: string; grosor: number }`. Deshacer y rehacer con arrays inmutables. `borrarEn(trazos, x, y, radio)` borra trazos enteros.
- `svg.ts`: `aSvg(lienzo): string` y `deSvg(texto): Lienzo | null`. Formato: `<svg data-nuedu-lienzo="1" viewBox>`, fondo blanco y un `<path d fill data-p data-g>` por trazo.
- **Seguridad:** `deSvg` usa `DOMParser`, lee solo esos atributos y valida números y colores. Nunca inyectar el SVG con `innerHTML`.
- **Guardar:** al acabar cada trazo, en cadena, con `api.saveNote(path, esperado, svg)`. Si devuelve `conflicto`, preguntar entre recargar y sobrescribir. No hace falta comando nuevo.
- «Insertar lienzo»: `api.saveAttachment(nota, "lienzo.svg", bytes)`, `insertImages` y abrir la pestaña. El doble clic en la imagen ya abre el visor, que será el editor.
- Interfaz: lápiz, borrador, 4 colores, 3 grosores, deshacer, rehacer, zoom, `touch-action: none`, botones con nombre accesible.
- Tests: ida y vuelta `aSvg`/`deSvg`, SVG ajeno devuelve null, atributos maliciosos descartados, borrar y deshacer.

## Fase D. LaTeX

**Ficheros:** `crates/nuedu-tex/`, `cmd/tex.rs`, `api/tex.ts`, `viewers/TexViewer.svelte`, `settings/Latex.svelte`, `i18n/tex.ts`.

- `pub fn motor(dir_app: &Path) -> Option<Motor>`: Tectonic descargado, `tectonic` del PATH y después `latexmk`.
- `pub fn compilar(m: &Motor, tex: &Path, salida: &Path, cancelar: &AtomicBool) -> Result<PathBuf, Fallo>`, con `Fallo { linea: Option<u32>, mensaje, registro }`. Tiempo máximo de 10 min.
  - Tectonic: `-X compile --untrusted --outdir <salida> <tex>`
  - latexmk: `-norc -pdf -interaction=nonstopmode -halt-on-error -no-shell-escape -outdir=<salida>`. **`-norc` es obligatorio**: un `latexmkrc` de la carpeta ejecuta Perl.
- Salida en `.nuedu/tex/<hash de la ruta>/`. Está dentro de la bóveda, oculta al árbol y al vigilante, y `PdfViewer` la abre sin cambios.
- `TexViewer`: PDF si está al día; si no, compila, con progreso y «Cancelar». Botones «Recompilar» (cubre `\input` cambiados) y «Ver fuente». Avisar de que la primera vez descarga paquetes.
- Sin motor: fuente en solo lectura y botón «Descargar Tectonic».
- Descargas de `tectonic@0.17.0`, descomprimidas con el `tar` del sistema (sin dependencia nueva):
  - Linux x86_64 musl: `8533d07f9ccbd7a65824b9e0459041bca34af1eb33daba48f59215593753a3b7`
  - macOS arm64: `a3f1cac7c5678f01661a92212f58480ae3b0634115d880dbc59e2953ded45667`
  - Windows x64 msvc: `f61ce51f0b0ade1015b7de7ef368541c5424e9756ecbd0d7af97d6d48030845f`
- Tests: análisis de `error: c.tex:1: …`, argumentos exactos por motor, motor ausente. Compilación real, `#[ignore]`.

## Fase E. Del lienzo a la nota (después de C)

**Puerta de entrada:** instalar Ollama con permiso del usuario y probar 10 páginas suyas con `qwen3-vl:4b-instruct` y `glm-ocr:q8_0`. Anotar errores y tiempo. Si corregir cuesta más que copiar, hacer solo la parte de gráficas.

**Ficheros:** `crates/nuedu-ocr/`, `cmd/reconocer.rs`, `api/reconocer.ts`, `canvas/boceto.ts`, `canvas/CanvasEditor.svelte`, `CaptureModal.svelte`, `workspace.svelte.ts` (tipo de `capture`), `settings/Vision.svelte`, `i18n/reconocer.ts`.

- `nuedu-ocr/src/vision.rs` (`ureq`, `serde_json`): `pub fn transcribir(base: &str, modelo: &str, png: &[u8]) -> Result<String, String>`. `POST {base}/chat/completions` con `image_url` en `data:image/png;base64,…`. Pide Markdown, fórmulas entre `$`, idioma original y nada inventado.
- **Solo `localhost`, `127.0.0.1` y `[::1]`, sin seguir redirecciones**, para cumplir «sin nube». Base por defecto: `http://127.0.0.1:11434/v1`.
- `pub fn idioma(texto: &str) -> Option<&'static str>` con `whatlang` 0.18 (MIT). Se muestra en la revisión.
- `pub fn leer_imagen(png: &[u8], idiomas: &[&str]) -> Result<Texto, String>`: el OCR actual como respaldo, con aviso de mala calidad en manuscrito.
- PNG generado en el webview desde el SVG, sobre fondo blanco.
- Cada fórmula se valida con KaTeX (`throwOnError: true`). Las que fallen se avisan y no se descartan.
- Resultado a `ws.capture`, que ya permite crear nota o añadir a la abierta. Añadir `lienzo?: string` para insertar `![](…)` con `relativeSrc`.
- `boceto.ts`: el usuario selecciona la zona. `ejes(trazos)` busca los dos trazos largos casi rectos y perpendiculares. `aGrafica(trazos, {xmin, xmax, ymin, ymax}): string` muestrea cada curva en 10 x uniformes y genera `tipo: linea`. Si no hay ejes claros, el usuario los marca. Una curva que retrocede en x se rechaza con mensaje.
- Tests: recta y parábola sintéticas con error menor del 3 %, ejes invertidos, URL no local rechazada, respuesta vacía o no JSON.

## Reparto

| Fase | Depende de | Ficheros exclusivos que podrían chocar |
|---|---|---|
| 0 | nada | todos los compartidos |
| A | 0 | `index.rs`, `VaultPanel`, `NoteProperties` |
| B | 0 | `blocks.ts`, `tables.ts`, `Editor.svelte`, exportadores, `imports.ts` |
| C | 0 | `lib.rs`, `menu.ts`, `canvas/`, `package.json` |
| D | 0 | `nuedu-tex`, `TexViewer` |
| E | C | `nuedu-ocr`, `CaptureModal`, `workspace.svelte.ts`, `canvas/` |

`Cargo.lock` puede chocar al integrar: regenerarlo, no fusionarlo a mano. Si solo hay un programador: 0, A, B, D, C, E. En cada fase, las cinco comprobaciones de `AGENTS.md`. Los `Err("…")` literales de Rust necesitan traducción o fallará `i18n.test.mjs`.

## Riesgos y sin comprobar

- El corpus semántico es mínimo: repetir con notas reales antes de fijar el umbral 0,15.
- Presión por GDK en X11 y Wayland con el Wacom: la API existe, no la he ejecutado.
- Ningún reconocimiento de manuscrito probado, ni calidad ni velocidad.
- Windows y macOS: nada ejecutado. Falta leer `nuedu-ocr/src/{macos,windows}.rs` para `leer_imagen`, y comprobar que `tar` abre el zip en Windows.
- No hay paquete fijado para macOS Intel ni Linux ARM: usar allí el Tectonic del sistema.
- `GET /v1/models` para listar modelos no lo verifiqué; si falla, que el usuario escriba el nombre.

## Fuera de alcance

Borrado parcial de trazos, capas, edición de `.tex`, vídeos remotos, servidor de visión en otra máquina, índice en disco, tipos nuevos de gráfica.

**Fuentes:** [WebEventFactory.cpp](https://raw.githubusercontent.com/WebKit/WebKit/main/Source/WebKit/Shared/gtk/WebEventFactory.cpp), [WebKit 204115](https://bugs.webkit.org/show_bug.cgi?id=204115), [model2vec-rs](https://docs.rs/crate/model2vec-rs/latest), [fastembed](https://docs.rs/crate/fastembed/latest), [blink](https://huggingface.co/minishlab/blink-multilingual-64M), [Tectonic](https://github.com/tectonic-typesetting/tectonic/releases), [API de Ollama](https://docs.ollama.com/api/openai-compatibility), [latex.js](https://www.npmjs.com/package/latex.js).


---

# Revisión de la fase C: base en el motor de Rnote

Sustituye a la «Fase C» y corrige «Trazo» y la fase E de arriba.

# Texto sustitutivo para `docs/PLAN.md`

## En «Decisiones», sustituir el punto «Trazo»

- **Trazo:** port parcial de `rnote-compose` 0.15.0 (rev. `cc487bb`, GPL-3.0-or-later) en `crates/nuedu-tinta`, con `ink-stroke-modeler-rs` 0.1. No se enlaza rnote: obliga a cairo y pango en los tres sistemas. Comando Tauri: 2 ms de mediana con 240 puntos y 7 ms con 1200. Se retira `perfect-freehand`.

## Fase C. Lienzo

**C0. Prueba con hardware, antes de la interfaz.** Implementar `presion.rs` y registrar los valores con el Wacom integrado y el Intuos, en Wayland y X11. Anotar presión, origen `Pen`/`Eraser`, eventos por segundo y si la presión llega antes que su `pointermove`. Si no hay presión, seguir con 0,5 y avisar. Si los trazos rápidos salen poligonales, probar `gdk::Window::set_event_compression(false)`.

**Pendiente: nadie lo ha probado con hardware.** Cómo hacerlo, en Wayland y en X11 (`GDK_BACKEND=x11`), con cada tableta:

1. `NUEDU_LAPIZ=1 npm run tauri dev 2>&1 | grep '^lapiz:'`, abrir una nota, «Insertar › Insertar lienzo» y dibujar.
2. Cada línea da tipo de evento, hora GDK en ms, origen (`Pen`, `Eraser`, `Mouse`), presión y dispositivo. De ahí salen la presión, el borrador y los eventos por segundo.
3. Orden frente a la página: en el inspector, `localStorage.nuedu_lapiz = "1"` y mirar en la consola si `lapiz` sale antes que `pointerdown`.

**Ficheros**
- Nuevos: `crates/nuedu-tinta/{Cargo.toml,src/lib.rs}`, `src-tauri/src/cmd/tinta.rs`, `src/lib/api/tinta.ts`, `src/lib/canvas/{model,svg}.ts`, `src/lib/canvas/lienzo.test.mjs`, `src/lib/features/lienzo.ts`.
- Cambian: `src-tauri/Cargo.toml`, `cmd/mod.rs`, `lib.rs` (`generate_handler!`), `presion.rs`, `canvas/CanvasEditor.svelte`, `menu.ts`, `workspace.svelte.ts`, `workspace/session.ts`, `i18n/lienzo.ts`, `Icon.svelte`, `package.json` y `package-lock.json`.

### C1. `nuedu-tinta`
Dependencias: `ink-stroke-modeler-rs = "0.1"` y `serde`. Sin kurbo, piet ni cairo.

Cabecera: «Portado de rnote-compose 0.15.0 (rev. cc487bb), © The Rnote Authors, GPL-3.0-or-later. Modificado en 2027 para Nuedu».

```rust
pub type Entrada = [f64; 4]; // x, y, presión 0..1, segundos desde el inicio
pub type Punto = [f64; 3];   // x, y, presión
#[derive(Serialize)] pub struct Trazado { pub puntos: Vec<Punto>, pub d: String }

pub fn trazar(entradas: &[Entrada], grosor: f64, fin: bool) -> Trazado;
pub fn contorno(puntos: &[Punto], grosor: f64) -> String;
fn modelar(entradas: &[Entrada], fin: bool) -> Vec<Punto>;
fn simplificar(puntos: &[Punto], grosor: f64, tolerancia: f64) -> Vec<Punto>;
```

- `trazar` no guarda estado: recibe el trazo entero cada vez y hace `modelar`, `simplificar` a 0,1 y `contorno`.
- `modelar` parte de `ModelerParams::suggested()` con los valores de rnote:
  - `sampling_min_output_rate: 120.0`
  - `sampling_end_of_stroke_stopping_distance: 0.01`
  - `sampling_end_of_stroke_max_iterations: 20`
  - `sampling_max_outputs_per_call: 200`
  - `stylus_state_modeler_max_input_samples: 20`
- Eventos: `Down`, `Move` y, si `fin`, `Up`. Si no es el final, añadir `predict()`.
- `TooFarApart` (pausa de más de 1,6 s): añadir la última entrada cruda y reiniciar con `Down`. Sin ese punto se recorta la esquina. Ignorar duplicados y tiempos hacia atrás.
- `simplificar`: Ramer-Douglas-Peucker iterativo sobre (x, y, presión × grosor).
- `contorno`: una cápsula por segmento, con radios `grosor*p/2` y dos decimales: `M an A ra ra 0 0 0 ap L bp A rb rb 0 0 0 bn Z`. Un solo punto da un círculo.

### C2. Comandos
```rust
#[tauri::command(async)] pub fn tinta_trazar(entradas: Vec<Entrada>, grosor: f64, fin: bool) -> Trazado
#[tauri::command(async)] pub fn tinta_contornos(trazos: Vec<(Vec<Punto>, f64)>) -> Vec<String>
```
El segundo recalcula contornos al abrir un lienzo y al mover una selección.

### C3. `presion.rs` (Linux)
`conectar(&WebviewWindow)` ya existe y se llama desde `lib.rs`. Dentro de `with_webview`, usar `w.inner().connect_event`, `event.axis(AxisUse::Pressure)` y `source_device()`.

```rust
#[derive(Clone, PartialEq, Serialize)] struct Lapiz { presion: Option<f64>, borrador: bool }
fn lectura(presion: Option<f64>, origen: gdk::InputSource) -> Lapiz
```

Emitir `lapiz` solo al cambiar, con la presión redondeada a milésimas, y devolver siempre `Propagation::Proceed`. Los orígenes que no son lápiz dan `presion: None`. En el webview: `lapiz.presion ?? (e.pressure || 0.5)`.

### C4. Modelo y SVG (TypeScript)
```ts
type Punto = [number, number, number];
type Trazo = { puntos: Punto[]; color: string; grosor: number; d: string };
type Lienzo = { ancho: number; alto: number; trazos: Trazo[] };
tocados(trazos, x, y, radio): Set<Trazo>   // distancia a segmento + medio grosor
dentro(trazos, caja): Set<Trazo>
mover(trazos, elegidos, dx, dy): Trazo[]   // después, tinta_contornos
aSvg(l: Lienzo): string
deSvg(texto: string): Lienzo | null        // con d vacío
```

- **Formato:** `<svg xmlns data-nuedu-lienzo="1" width height viewBox>`, un `<rect>` blanco y un `<path d fill data-p="x,y,p …" data-g>` por trazo. `width` y `height` son necesarios para el PDF.
- **Se guardan los puntos suavizados y simplificados**, no la entrada cruda.
- **Seguridad:** `deSvg` usa `DOMParser`, lee solo `data-p`, `data-g`, `fill` y tamaño, exige números finitos y acotados y color `#rrggbb`, e **ignora `d`**, que recalcula Rust. Nunca `innerHTML`.
- **No perder datos:** si el fichero lleva `data-nuedu-lienzo` pero algún trazo no es válido, `deSvg` devuelve null y se abre como imagen, sin guardar encima.
- **Deshacer y rehacer:** pilas de arrays inmutables.

### C5. `CanvasEditor.svelte`
- Dos `<svg>` superpuestos: trazos terminados y trazo en curso. Solo el segundo se repinta al dibujar.
- **Trazo en curso:** acumular puntos de `pointermove` (con `getCoalescedEvents` si existe) y pedir `tinta_trazar` con **una sola petición en vuelo**. Al volver, pintar y repetir si hay puntos nuevos. Al levantar, pedir con `fin: true` y mantener el provisional hasta recibirlo. Cada trazo lleva su objeto, para poder empezar otro mientras acaba el anterior.
- Coordenadas divididas por el zoom; tiempos desde el primer `timeStamp`.
- `pointercancel` descarta el trazo. `touch-action: none`; el dedo (`pointerType === "touch"`) desplaza, como en `ImageViewer`.
- Herramientas: lápiz, borrador de trazo entero (también con el extremo `Eraser`), selección rectangular para mover y borrar, 4 colores, 3 grosores, deshacer, rehacer y zoom. Botones con nombre accesible y `aria-pressed`; Supr, Ctrl+Z y Ctrl+Mayús+Z.
- Hoja inicial de 794 × 1123. Crece al terminar un trazo cerca del borde inferior.
- **Guardar:** tras cada cambio, con `api.saveNote(path, esperado, svg)`. Una escritura a la vez; si llegan cambios, guardar después solo el último estado. Ante `conflicto`, preguntar entre recargar y sobrescribir.
- **Cerrar sin perder el trazo:** registrar `ws.flushLienzo: (() => Promise<boolean>) | null`, esperarlo en `ws.flush()` y también antes de leer al montar el editor.
- Si el fichero cambia desde fuera y no hay nada pendiente, recargar; los guardados propios no remontan.

### C6. Insertar
`insertarLienzo()` en `features/lienzo.ts`, siguiendo `insertarEsquema`: `api.saveAttachment(nota, "lienzo.svg", bytes)`, comprobar que la nota sigue activa, `insertImages` y abrir la pestaña. Entrada «Lienzo» en `newMenu()`.

### Tests
- **Rust:** toque único da círculo; recta de 240 entradas queda en 2 puntos; el final queda a menos de 0,1 px del último punto lento; grosor proporcional a la presión; pausa de 3 s conserva la esquina; duplicados y tiempo hacia atrás no fallan; vacío da vacío; ningún `NaN` en `d`. `lectura` con lápiz, borrador y ratón.
- **JS:** ida y vuelta `aSvg`/`deSvg`; SVG ajeno o trazo inválido da null; `d`, `onload` y colores maliciosos no pasan; tocar, seleccionar, mover, borrar y deshacer; `flush` espera al lienzo.
- **Manual:** presión, borrador físico, trazo rápido, 2000 trazos y cierre justo después de escribir.

**Orden:** C0, C1 con tests, C2, C4, C5, C6. Quitar `perfect-freehand` en C1. Terminar con las cinco comprobaciones de `AGENTS.md`.

## Cambios en la fase E

- `boceto.ts` recibe `Trazo[]` con `puntos` ya suavizados; no analiza el SVG. Los puntos no están espaciados por igual, así que hay que interpolar en los segmentos.
- La zona se elige con la selección de C (`dentro`). El PNG sale de `aSvg` con solo esos trazos, recortando el `viewBox`.
- Añadir `nuedu-tinta` a lo que E necesita de C. El resto no cambia, incluida la prueba previa de modelos.

## Cambios en reparto, riesgos y alcance

- **Reparto, fila C:** `nuedu-tinta`, `cmd/mod.rs`, `lib.rs`, `menu.ts`, `canvas/`, `workspace.svelte.ts`, `session.ts`, `package.json`. E va después porque comparte `workspace.svelte.ts` y `canvas/`.
- **Dependencias:** entra `ink-stroke-modeler-rs` 0.1; sale `perfect-freehand`.
- **Fuera de alcance:** borrado parcial, formas, texturas, importar `.xopp` y `.rnote`.
- **Riesgos:**
  - `ink-stroke-modeler-rs` es una versión 0.1 y se declara reescritura parcial. `Cargo.lock` la fija.
  - Una hoja densa puede pasar de 1 MB (estimación) y cada guardado envía el contenido anterior y el nuevo. Si se nota, espaciar los guardados.
  - Las mejoras futuras de rnote habrá que portarlas a mano.

---

