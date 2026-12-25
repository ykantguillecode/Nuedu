<script lang="ts">
  import { ws } from "./workspace.svelte";
  import {
    bold, italic, strikethrough, bulletList, numberedList, taskList, quote,
    heading, codeBlock, link, image, inlineMath, displayMath,
  } from "./editorCommands";
  import Icon from "./Icon.svelte";

  let more: HTMLDetailsElement;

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
  <button class="icon-btn" title="Negrita (Ctrl+B)" aria-label="Negrita" onclick={() => run(bold)}><Icon name="bold" size={16} /></button>
  <button class="icon-btn" title="Cursiva (Ctrl+I)" aria-label="Cursiva" onclick={() => run(italic)}><Icon name="italic" size={16} /></button>
  <button class="icon-btn" title="Lista con viñetas (Ctrl+Mayús+8)" aria-label="Lista con viñetas" onclick={() => run(bulletList)}><Icon name="list" size={16} /></button>
  <button class="icon-btn" title="Lista de tareas (Ctrl+Mayús+9)" aria-label="Lista de tareas" onclick={() => run(taskList)}><Icon name="tasks" size={16} /></button>
  <details bind:this={more}>
    <summary class="icon-btn" title="Más herramientas Markdown" aria-label="Más herramientas Markdown"><Icon name="more" size={16} /></summary>
    <div class="menu">
      <div class="group">
        <button onclick={() => pick(() => run(heading(1)))}><Icon name="heading" size={15} />Título 1 <kbd>Ctrl+Alt+1</kbd></button>
        <button onclick={() => pick(() => run(heading(2)))}><Icon name="heading" size={15} />Título 2 <kbd>Ctrl+Alt+2</kbd></button>
        <button onclick={() => pick(() => run(heading(3)))}><Icon name="heading" size={15} />Título 3 <kbd>Ctrl+Alt+3</kbd></button>
      </div>
      <div class="group">
        <button onclick={() => pick(() => run(numberedList))}><Icon name="ordered" size={15} />Lista numerada</button>
        <button onclick={() => pick(() => run(quote))}><Icon name="quote" size={15} />Cita</button>
        <button onclick={() => pick(() => run(strikethrough))}><Icon name="strike" size={15} />Tachado</button>
        <button onclick={() => pick(() => run(codeBlock))}><Icon name="code" size={15} />Bloque de código</button>
      </div>
      <div class="group">
        <button onclick={() => pick(() => run(link))}><Icon name="link" size={15} />Enlace <kbd>Ctrl+K</kbd></button>
        <button onclick={() => pick(() => run(image))}><Icon name="image" size={15} />Imagen</button>
        <button onclick={() => pick(() => run(inlineMath))}><Icon name="sigma" size={15} />Fórmula en línea <kbd>Ctrl+Alt+M</kbd></button>
        <button onclick={() => pick(() => run(displayMath))}><Icon name="sigma" size={15} />Fórmula en bloque</button>
      </div>
      <div class="group">
        <button onclick={() => pick(() => ws.insertTable())}><Icon name="table" size={15} />Insertar tabla</button>
        <button onclick={() => pick(() => { void ws.insertEmoji(); })}><Icon name="smile" size={15} />Insertar emoji…</button>
      </div>
    </div>
  </details>
</div>

<style>
  .toolbar { display: flex; align-items: center; gap: 2px; padding: 0 6px; flex-shrink: 0; }
  details { position: relative; }
  summary { list-style: none; }
  summary::-webkit-details-marker { display: none; }
  .menu { position: absolute; right: 0; top: calc(100% + 5px); z-index: 100; width: 230px; max-height: min(70vh, 420px); overflow-y: auto; padding: 4px; background: var(--popup); border: 1px solid var(--border); border-radius: 8px; box-shadow: 0 8px 24px #0008; }
  .group { padding: 3px 0; border-bottom: 1px solid var(--border); }
  .group:last-child { border-bottom: 0; }
  .group button { width: 100%; display: flex; align-items: center; gap: 9px; padding: 6px 8px; color: var(--text); background: transparent; border: 0; border-radius: 4px; text-align: left; cursor: pointer; font: inherit; font-size: 12px; }
  .group button:hover { background: var(--hover); }
  kbd { margin-left: auto; color: var(--muted); font: inherit; font-size: 11px; }
</style>
