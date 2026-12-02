<script lang="ts">
  import { ws } from "./workspace.svelte";
  import {
    bold, italic, strikethrough, bulletList, numberedList, taskList, quote,
    heading, codeBlock, link, image, inlineMath, displayMath,
  } from "./editorCommands";

  let more: HTMLDetailsElement;
  const enabled = $derived(ws.active?.kind === "note");

  function run(command: (view: NonNullable<typeof ws.view>) => boolean) {
    if (!ws.view) return;
    command(ws.view);
  }

  function pick(action: () => void) {
    more.open = false;
    action();
  }
</script>

<div class="toolbar" aria-label="Herramientas de edición Markdown">
  <button class="strong" title="Negrita (Ctrl+B)" aria-label="Negrita" disabled={!enabled} onclick={() => run(bold)}>B</button>
  <button class="italic" title="Cursiva (Ctrl+I)" aria-label="Cursiva" disabled={!enabled} onclick={() => run(italic)}>I</button>
  <button title="Lista con viñetas (Ctrl+Mayús+8)" aria-label="Lista con viñetas" disabled={!enabled} onclick={() => run(bulletList)}>•</button>
  <button title="Lista de tareas (Ctrl+Mayús+9)" aria-label="Lista de tareas" disabled={!enabled} onclick={() => run(taskList)}>☐</button>
  <details bind:this={more}>
    <summary title="Más herramientas Markdown" aria-label="Más herramientas Markdown">···</summary>
    <div class="menu">
      <div class="group">
        <button onclick={() => pick(() => run(heading(1)))}>Título 1 <kbd>Ctrl+Alt+1</kbd></button>
        <button onclick={() => pick(() => run(heading(2)))}>Título 2 <kbd>Ctrl+Alt+2</kbd></button>
        <button onclick={() => pick(() => run(heading(3)))}>Título 3 <kbd>Ctrl+Alt+3</kbd></button>
      </div>
      <div class="group">
        <button onclick={() => pick(() => run(numberedList))}>Lista numerada</button>
        <button onclick={() => pick(() => run(quote))}>Cita</button>
        <button onclick={() => pick(() => run(strikethrough))}>Tachado</button>
        <button onclick={() => pick(() => run(codeBlock))}>Bloque de código</button>
      </div>
      <div class="group">
        <button onclick={() => pick(() => run(link))}>Enlace <kbd>Ctrl+K</kbd></button>
        <button onclick={() => pick(() => run(image))}>Imagen</button>
        <button onclick={() => pick(() => run(inlineMath))}>Fórmula en línea <kbd>Ctrl+Alt+M</kbd></button>
        <button onclick={() => pick(() => run(displayMath))}>Fórmula en bloque</button>
      </div>
      <div class="group">
        <button onclick={() => pick(() => ws.insertTable())}>Insertar tabla</button>
        <button onclick={() => pick(() => { void ws.insertEmoji(); })}>Insertar emoji…</button>
      </div>
    </div>
  </details>
</div>

<style>
  .toolbar { display: flex; align-items: center; gap: 2px; padding: 0 6px; flex-shrink: 0; }
  .toolbar > button, summary { min-width: 27px; height: 27px; display: grid; place-items: center; padding: 0 5px; color: var(--muted); background: transparent; border: 0; border-radius: 5px; cursor: pointer; font: inherit; font-size: 13px; }
  .toolbar > button:hover:not(:disabled), summary:hover { color: #fff; background: #3a3d41; }
  .toolbar > button:disabled { opacity: .35; cursor: default; }
  .strong { font-weight: 700 !important; }
  .italic { font-style: italic !important; }
  details { position: relative; }
  summary { list-style: none; font-weight: 700; letter-spacing: 1px; }
  summary::-webkit-details-marker { display: none; }
  .menu { position: absolute; right: 0; top: calc(100% + 5px); z-index: 100; width: 230px; max-height: min(70vh, 420px); overflow-y: auto; padding: 4px; background: #252526; border: 1px solid var(--border); border-radius: 8px; box-shadow: 0 8px 24px #0008; }
  .group { padding: 3px 0; border-bottom: 1px solid var(--border); }
  .group:last-child { border-bottom: 0; }
  .group button { width: 100%; display: flex; justify-content: space-between; padding: 6px 8px; color: var(--text); background: transparent; border: 0; border-radius: 4px; text-align: left; cursor: pointer; font: inherit; font-size: 12px; }
  .group button:hover { background: var(--hover); }
  kbd { color: var(--muted); font: inherit; font-size: 11px; }
</style>
