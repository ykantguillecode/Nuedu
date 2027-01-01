<!-- Barra de menús: una sola parada de tabulación; F10 o Alt llevan a ella. -->
<script lang="ts">
  import { tick } from "svelte";
  import { t } from "./i18n.svelte";
  import { barra } from "./menubar";
  import { ws } from "./workspace.svelte";

  const mac = /Mac/.test(navigator.userAgent);
  const menus = $derived(barra());
  let el: HTMLDivElement;
  let current = $state(0);
  let altAlone = false;

  const button = (i: number) => el.querySelectorAll<HTMLButtonElement>("button")[i];

  function open(i: number) {
    current = i;
    const r = button(i).getBoundingClientRect();
    ws.showMenu({ clientX: r.left, clientY: r.bottom }, menus[i].items(), i);
  }

  function focusBar() {
    const from = document.activeElement as HTMLElement | null;
    if (from && !el.contains(from)) ws.focusBack = from;
    ws.menu = null;
    button(current).focus();
  }

  const back = () => {
    ws.menu = null;
    ws.focusBack?.focus();
  };

  /** Izquierda y derecha cambian de menú, con el desplegable abierto o no. */
  async function move(step: number) {
    const opened = ws.menu?.bar !== undefined;
    current = ((ws.menu?.bar ?? current) + step + menus.length) % menus.length;
    if (!opened) return button(current).focus();
    button(current).focus();
    await tick();
    open(current);
  }

  function onkeydowncapture(e: KeyboardEvent) {
    altAlone = e.key === "Alt" && !e.repeat && !mac && !e.ctrlKey && !e.shiftKey;
    const inside = el.contains(e.target as Node) || ws.menu?.bar !== undefined;
    if (e.key === "F10" && !e.shiftKey) focusBar();
    else if (!inside) return;
    else if (e.key === "ArrowLeft") void move(-1);
    else if (e.key === "ArrowRight") void move(1);
    else if (!ws.menu && (e.key === "ArrowDown" || e.key === "ArrowUp")) open(current);
    else if (!ws.menu && e.key === "Escape") back();
    else return;
    e.preventDefault();
    e.stopPropagation();
  }

  function onkeyup(e: KeyboardEvent) {
    if (e.key !== "Alt" || !altAlone) return;
    altAlone = false;
    e.preventDefault();
    if (el.contains(document.activeElement)) back();
    else focusBar();
  }
</script>

<svelte:window {onkeydowncapture} {onkeyup} onpointerdown={() => (altAlone = false)} />

<div class="menubar" role="menubar" aria-label={t("Menú principal")} bind:this={el}>
  {#each menus as m, i (i)}
    <button
      role="menuitem"
      aria-haspopup="menu"
      aria-expanded={ws.menu?.bar === i}
      tabindex={current === i ? 0 : -1}
      class:open={ws.menu?.bar === i}
      onmousedown={(e) => e.preventDefault()}
      onmouseenter={() => { if (ws.menu?.bar !== undefined && ws.menu.bar !== i) open(i); }}
      onfocus={() => (current = i)}
      onclick={(e) => { e.stopPropagation(); if (ws.menu?.bar === i) ws.menu = null; else open(i); }}
    >{m.label}</button>
  {/each}
</div>

<style>
  .menubar { display: flex; align-items: center; gap: 1px; padding: 0 4px; flex-shrink: 0; }
  button { height: 26px; padding: 0 9px; background: none; border: 0; border-radius: 5px; font-size: 13px; cursor: pointer; white-space: nowrap; }
  button:hover, button.open { background: var(--hover); color: var(--strong); }
  @media (max-width: 700px) { button { padding: 0 6px; font-size: 12.5px; } }
</style>
