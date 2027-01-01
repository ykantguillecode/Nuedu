<script lang="ts">
  import { tick } from "svelte";
  import { input } from "./actions";
  import { t } from "./i18n.svelte";
  import type { MenuItem } from "./menu";
  import { ws } from "./workspace.svelte";

  let el = $state<HTMLDivElement>();
  const marks = $derived(ws.menu?.items.some((i) => i.checked !== undefined) ?? false);
  const buttons = () => [...(el?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? [])];

  /** `back`: devolver el foco a donde estaba; no si se pulsó en otro sitio. */
  function close(back = false) {
    if (!ws.menu) return;
    ws.menu = null;
    if (!back || !ws.focusBack?.isConnected) return;
    ws.focusBack.focus();
    // En una celda de tabla el navegador no recuerda la selección; CodeMirror sí.
    const range = ws.rangeBack;
    if (range && ws.focusBack !== ws.view?.contentDOM && ws.focusBack.isContentEditable && ws.focusBack.contains(range.startContainer)) {
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
    }
  }

  function run(it: MenuItem) {
    close(true);
    void it.action?.();
  }

  $effect(() => {
    const menu = ws.menu;
    if (!menu) return;
    void tick().then(() => {
      if (!el || ws.menu !== menu) return;
      const r = el.getBoundingClientRect();
      if (r.right > window.innerWidth - 4) el.style.left = `${Math.max(4, window.innerWidth - r.width - 4)}px`;
      // Abierto con el ratón no se roba el foco: una celda de tabla se confirmaría al perderlo.
      if (input.keyboard) buttons()[0]?.focus();
    });
  });

  function onkeydown(e: KeyboardEvent) {
    if (!ws.menu || e.ctrlKey || e.metaKey || e.altKey) return;
    const list = buttons();
    const i = list.indexOf(document.activeElement as HTMLButtonElement);
    const focus = (n: number) => list[(n + list.length) % list.length]?.focus();
    if (e.key === "Escape" || e.key === "Tab") close(true);
    else if (e.key === "ArrowDown") focus(i + 1);
    else if (e.key === "ArrowUp") focus(i < 0 ? -1 : i - 1);
    else if (e.key === "Home") focus(0);
    else if (e.key === "End") focus(-1);
    else if (i >= 0 && (e.key === "Enter" || e.key === " ")) list[i].click();
    else if (e.key.length === 1 && e.key !== " ") {
      const c = e.key.toLowerCase();
      [...list.slice(i + 1), ...list.slice(0, i + 1)].find((b) => b.textContent?.trim().toLowerCase().startsWith(c))?.focus();
    } else return;
    e.preventDefault();
    e.stopPropagation();
  }

  const keys = (hint?: string) => hint?.replace("Ctrl", "Control").replace("Mayús", "Shift");
</script>

<svelte:window
  onclick={() => close()}
  onblur={() => close()}
  onresize={() => close()}
  onkeydowncapture={onkeydown}
  oncontextmenucapture={() => close()}
/>

{#if ws.menu}
  <!-- svelte-ignore a11y_interactive_supports_focus -->
  <div class="menu" role="menu" bind:this={el} style:left="{ws.menu.x}px" style:top="{ws.menu.y}px" style:max-height="calc(100vh - {ws.menu.y + 8}px)">
    {#each ws.menu.items as it}
      {#if it.separator}
        <hr />
      {:else}
        <button
          role={it.checked === undefined ? "menuitem" : it.radio ? "menuitemradio" : "menuitemcheckbox"}
          aria-checked={it.checked}
          aria-keyshortcuts={keys(it.hint)}
          tabindex="-1"
          class:danger={it.danger}
          disabled={it.disabled}
          onmousedown={(e) => e.preventDefault()}
          onclick={(e) => { e.stopPropagation(); run(it); }}
        >
          {#if marks}<span class="mark" aria-hidden="true">{it.checked ? (it.radio ? "●" : "✓") : ""}</span>{/if}
          <span class="t">{it.label}</span>
          {#if it.hint}<kbd>{it.hint.replace("Mayús", t("Mayús"))}</kbd>{/if}
        </button>
      {/if}
    {/each}
  </div>
{/if}

<style>
  .menu { position: fixed; z-index: 4000; min-width: 220px; max-width: min(340px, calc(100vw - 8px)); box-sizing: border-box; overflow: auto; padding: 4px; background: var(--popup); border: 1px solid var(--border); border-radius: 8px; box-shadow: 0 8px 28px var(--shadow); }
  button { display: flex; align-items: center; gap: 24px; width: 100%; min-height: 28px; flex-shrink: 0; padding: 0 10px; background: none; border: 0; border-radius: 5px; color: var(--text); font-size: 13px; text-align: left; cursor: pointer; }
  button:hover:not(:disabled), button:focus:not(:disabled) { background: var(--accent); color: var(--on-accent); outline: none; }
  button:disabled { opacity: .4; cursor: default; }
  .danger { color: var(--danger-text); }
  .danger:hover:not(:disabled), .danger:focus:not(:disabled) { background: var(--danger); color: var(--on-accent); }
  .mark { width: 12px; margin-right: -18px; flex-shrink: 0; text-align: center; font-size: 11px; }
  .t { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  kbd { font: inherit; font-size: 11px; color: var(--muted); }
  button:hover:not(:disabled) kbd, button:focus:not(:disabled) kbd { color: var(--on-accent); }
  hr { border: 0; border-top: 1px solid var(--border); margin: 4px 2px; }
</style>
