<div align="center">

<img src="src-tauri/icons/128x128.png" alt="Nuedu logo" width="128">

<h1 align="center">Nuedu</h1>

<p>Markdown notes for students, organised by subject and exam, stored as plain files on your disk.</p>

<p>
<a href="https://github.com/ykantguillecode/Nuedu/actions/workflows/ci.yml"><img src="https://github.com/ykantguillecode/Nuedu/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
<a href="https://github.com/ykantguillecode/Nuedu/releases"><img src="https://img.shields.io/github/v/release/ykantguillecode/Nuedu?include_prereleases" alt="Latest release"></a>
<a href="LICENSE"><img src="https://img.shields.io/github/license/ykantguillecode/Nuedu" alt="License"></a>
</p>

</div>

<p align="center"><img src="docs/screenshot.png" alt="Nuedu showing a note with a formula, a table and a chart" width="800"></p>

## Features

A desktop app for students: it organises notes by subject and term exam (*parcial*), written in Markdown. Everything is saved in a folder on your disk. There is no account, no sync and no cloud.

- A **vault** is an ordinary folder of `.md` files. Nuedu has no format of its own.
- Each subject can have **term exams** (or terms, or topics, depending on your studies).
- What Nuedu adds to a note (subject, term exam, font) goes in the YAML frontmatter.

**Subjects and term exams.** A subjects view with a card for each (teacher, credits, semester, description) and its dated term exams. A note's subject comes from its frontmatter and, failing that, from its folder. Renaming a subject keeps the old name as an alias and does not rewrite the notes.

**Setup wizard.** Opens if the vault has no `.nuedu/config.json`. Four steps: studies (University, High school or Self-study), detected subjects, writing (Inter Display or serif, size and width) and features. Everything can be changed later in Settings (File > Settings or Ctrl+,), which also holds system integration, plugins and shortcuts; each change applies immediately. Turning a feature off hides its button, shortcut and menu; it deletes no data.

**Window and menus.** Custom title bar with the File, Edit, Insert, Format, Study, View and Help menus (F10 or Alt). macOS keeps its native buttons.

**Appearance and language.** Light, dark or system theme (the default, and it follows changes live). Interface in Spanish (Spain) or English; by default Spanish if the system is in Spanish and English otherwise. Chosen in Settings > General, in the View menu or in the first wizard step, applied without restarting, and stored as app preferences, not vault settings. Data (frontmatter keys, `grafica` blocks, `.nuedu`) is not translated. Exported PDF and HTML are always light and use the chosen language.

**Editor.**
- Inline preview: markers are hidden outside the cursor's line.
- Tables editable in place, with widths saved in `<!-- cols: ... -->`.
- LaTeX formulas with KaTeX: `$...$` inline and `$$...$$` as a block.
- Images: `![text|300](adjuntos/foto.png)`, where the number is the width in pixels. Pasted images are saved in `adjuntos/`.
- Charts with a `grafica` block:

  ```grafica
  tipo: barras
  titulo: Grades
  x: P1, P2, P3
  Average: 6, 7.5, 8
  ```

  `tipo` accepts `barras` (bars), `linea` (line) or `puntos` (points). `x` holds the labels and each remaining line is a series. If the syntax is wrong, the block shows the error.
- Per-note serif font with `fuente: serif` in the frontmatter, or as the vault default.
- Outline: a mind map of the note with three levels of detail, exportable as SVG or insertable in the note.
- Search within the note and across the vault. Vault search ignores accents and ranks title matches first.

**Study.**
- Flashcards drawn from your notes (`question :: answer`, definitions, lists, tables, formulas, bold text), with no AI or network, and spaced repetition. Bad cards can be discarded.
- Mock exams (multiple choice, true or false, short answer and essay), with timer and penalty. Closing midway loses the attempt.
- Countdown to the next term exam in the status bar.

**Articles and files.**
- Save an article by DOI or PubMed as a note, with authors, journal and abstract.
- The vault shows every file: viewer for PDF, images, audio and video, with timestamps in the note. Other files open with the system app.

**Region OCR.** "Capture text from the screen" recognises a region and lets you save it as a note. On Linux it uses the screenshot portal and `tesseract` (with `tesseract-ocr-spa` for accents); on Windows and macOS, the system OCR.

**Search by meaning and tags.** With a model of about 268 MB downloaded from Settings > Local tools, search adds similar notes and the properties panel suggests tags. Everything is computed on your computer.

**Video, audio and PDF in notes.** `![](clase.mp4)` shows a player (accepts `|300` and `#t=`) and `![](tema.pdf#page=3)` the PDF page.

**Canvas.** "Insert canvas" opens a sheet for drawing by hand, with pen, eraser, selection and zoom; it is saved as SVG in `adjuntos/`. Pen pressure has not been tested with hardware.

**From canvas to note.** From the selection (or the whole canvas):
- "Create chart" turns drawn axes and curves into a `grafica` block, using geometry only. If it does not recognise the axes, you mark their area with a rectangle.
- "Convert to text" uses a vision model you already have on this computer (OpenAI-compatible API, for example Ollama), on `localhost` only; Nuedu does not install it. Without one it uses OCR, which reads handwriting badly. It has not yet been tried with any real model.

The result is reviewed before you save it as a note or add it to the open one.

**LaTeX.** `.tex` files are compiled to PDF with Tectonic (downloadable from Settings) or `latexmk`. On Linux compilation runs inside `bubblewrap` (required) and only sees the document's folder and subfolders; `../` paths leading outside it fail. On Windows and macOS there is no sandbox: compile only documents you trust.

**Plugins.** Installed from a folder, run isolated with no network, and ask for permissions. See [docs/PLUGINS.md](docs/PLUGINS.md).

**Import and export.**
- Import PDF: creates one note per file. Uses pdf-extract and, if that fails, libpdfium. It does no OCR, so a scanned PDF gives an error.
- Export a note (or a folder, to PDF) to PDF with Inter and formulas included, to self-contained HTML or to Markdown.

## Install

Download a package from the [latest release](https://github.com/ykantguillecode/Nuedu/releases/latest) (Linux, Windows and macOS).

## Usage

### Where data is stored

```
my-vault/
├── Biology/             folder = subject (while there is no subjects.json)
│   ├── P1/              subfolder = term exam
│   ├── adjuntos/        pasted images
│   └── Topic 1.md
└── .nuedu/
    ├── config.json      vault settings (wizard)
    ├── subjects.json    subjects and term exams
    ├── favorites.json   favourites
    ├── repaso.json      flashcard progress
    ├── examenes.json    mock exam history
    └── workspace.json   session: tabs and layout
```

Note frontmatter (all optional):

```yaml
---
asignatura: Genetics   # subject
parcial: P1            # term exam
fuente: serif          # font
etiquetas: [heredity, mendel]   # tags
---
```

- `asignatura: ninguna` keeps the note out of all subjects. If the frontmatter subject does not match the folder's, the folder's term exam is ignored.
- `subjects.json` is written the first time you edit subjects. Without it, subjects are derived from the top-level folders. If the file is corrupt, the app reports an error and does not overwrite it.
- Files are written atomically. `.orbitrs` and `.rsmd` folders from earlier versions are migrated to `.nuedu`.

### System integration

From **Settings > Integration** you can install, without administrator rights and reversibly, your platform's menus and associations: launcher and `nuedu://` links, Dolphin, Nautilus and Nemo menus, and the KRunner search on Linux; the Explorer menu on Windows; a global shortcut on Windows and macOS. The Nautilus script and the Explorer entry are always named "Guardar en Nuedu" (Save to Nuedu), even when the app is in English: renaming it with the language would orphan the one already installed.

Search from the system (from 3 letters, up to 8 results, in the last opened vault):

- **KDE:** KRunner, once enabled in Settings. Restart KRunner for it to appear.
- **GNOME:** only with the deb and rpm packages, which install the provider system-wide; the AppImage cannot.
- **Windows and macOS:** there is no provider of its own; it depends on the system index covering your `.md` files.

Command line:

```
nuedu [file…]                 opens files
nuedu --guardar <file…>       saves copies into the vault
nuedu --guardar-seleccion     creates a note from the selected (or copied) text
nuedu --ocr                   captures text from the screen
nuedu --sin-plugins           starts with plugins disabled
```

### Shortcuts

| Action | Shortcut |
|---|---|
| Menus | F10 or Alt |
| New note / settings | Ctrl+N / Ctrl+, |
| Search the vault | Ctrl+Shift+F |
| Save / close tab | Ctrl+S / Ctrl+W |
| Open folder | Ctrl+O |
| Sidebar | Ctrl+\\ |
| Switch tab | Ctrl+Tab, Ctrl+Shift+Tab |
| Search in the note | Ctrl+F or Ctrl+H |
| Properties / outline | Ctrl+Alt+B / Ctrl+M |
| Bold, italic, strikethrough | Ctrl+B, Ctrl+I, Ctrl+Shift+X |
| Headings 1-3 | Ctrl+Alt+1, 2, 3 |
| Bulleted, numbered, tasks | Ctrl+Shift+8, 7, 9 |
| Quote / code block | Ctrl+Shift+. / Ctrl+Alt+C |
| Link / image / inline formula | Ctrl+K / Ctrl+Alt+I / Ctrl+Alt+M |

## Build from source

You need Node.js with npm, Rust with edition 2024 (1.85 or later) and the Tauri 2 system dependencies for your platform. The repository does not pin Node versions.

```bash
npm install
npm run tauri dev          # app with hot reload
npm run tauri build        # distribution package
npm run check              # svelte-check
npm test                   # frontend tests
npm run build              # frontend only (output in build/)
cargo test --workspace
cargo clippy --workspace --all-targets
```

### Layout

- `src/`: frontend in Svelte 5 and SvelteKit. `lib/workspace/` holds the state in modules and `lib/api.ts` is the only bridge to Tauri.
- `src-tauri/`: thin Tauri commands, folder watching, session and desktop integration. Includes `libs/libpdfium.so`.
- `crates/nuedu-core/`: vault logic without Tauri (vault, index, frontmatter, subjects, config, flashcards, review and exams).
- `crates/nuedu-pdf/`: PDF text and viewer.
- `crates/nuedu-papers/`: DOI and PubMed.
- `crates/nuedu-ocr/`: capture, OCR and local vision model.
- `crates/nuedu-semantica/`: search by meaning and tags.
- `crates/nuedu-tinta/`: canvas strokes.
- `crates/nuedu-tex/`: LaTeX compilation.
- `crates/nuedu-descarga/`: verified downloads.
- `packaging/linux/`: files installed by deb and rpm.
- [docs/PARIDAD.md](docs/PARIDAD.md) (in Spanish): comparison with Notion and Obsidian and parity plan.

## Privacy

Nuedu does not sync or send telemetry. "Save article" queries doi.org and PubMed when you press "Search". The search model (huggingface.co) and Tectonic (GitHub) are downloaded only when you ask, and Tectonic fetches packages the first time it compiles. The vision model can only be on this computer. Remote images you put in a note are loaded from their server.

## Status and limitations

Alpha, version 1.0.0-alpha.7. The features described here are those of the current branch; the latest release may not have all of them.

- Daily use has only been tested on Linux. The Windows and macOS specific code (integration, OCR, global shortcut) has not been tested on real machines.
- The GNOME search provider and the Nautilus and Nemo menus have not been tested on those desktops.
- There is no sync, and none is planned.
- Flashcards come from rules applied to the text: some will be bad.
- Video and audio playback on Linux depends on the installed GStreamer codecs.

## License

GPL-3.0-or-later. See [LICENSE](LICENSE).
