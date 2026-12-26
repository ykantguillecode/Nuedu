<script lang="ts">
  import { t } from "./i18n.svelte";
  import { ws } from "./workspace.svelte";
  const close = () => (ws.menu = null);
</script>

<svelte:window
  onclick={close}
  onblur={close}
  onresize={close}
  onkeydown={(e) => { if (e.key === "Escape") close(); }}
  oncontextmenucapture={close}
/>

{#if ws.menu}
  <div class="menu" role="menu" style:left="{ws.menu.x}px" style:top="{ws.menu.y}px">
    {#each ws.menu.items as it}
      {#if it.separator}
        <hr />
      {:else}
        <button
          role="menuitem"
          class:danger={it.danger}
          disabled={it.disabled}
          onmousedown={(e) => e.preventDefault()}
          onclick={() => { const a = it.action; ws.menu = null; a?.(); }}
        >
          <span class="t">{it.label}</span>
          {#if it.hint}<kbd>{it.hint.replace("Mayús", t("Mayús"))}</kbd>{/if}
        </button>
      {/if}
    {/each}
  </div>
{/if}

<style>
  .menu { position: fixed; z-index: 1000; min-width: 220px; max-width: 300px; max-height: calc(100vh - 16px); overflow: auto; padding: 4px; background: var(--popup); border: 1px solid var(--border); border-radius: 8px; box-shadow: 0 8px 28px var(--shadow); }
  button { display: flex; justify-content: space-between; align-items: center; gap: 24px; width: 100%; min-height: 28px; flex-shrink: 0; padding: 0 10px; background: none; border: 0; border-radius: 5px; color: var(--text); font-size: 13px; text-align: left; cursor: pointer; }
  button:hover:not(:disabled) { background: var(--accent); color: var(--on-accent); }
  button:disabled { opacity: .4; cursor: default; }
  .danger { color: var(--danger-text); }
  .danger:hover:not(:disabled) { background: var(--danger); color: var(--on-accent); }
  .t { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  kbd { font: inherit; font-size: 11px; color: var(--muted); }
  button:hover:not(:disabled) kbd { color: var(--on-accent); }
  hr { border: 0; border-top: 1px solid var(--border); margin: 4px 2px; }
</style>