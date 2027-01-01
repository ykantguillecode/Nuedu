<script lang="ts">
  import { ws } from "./workspace.svelte";
  import { t } from "./i18n.svelte";

  let el: HTMLDialogElement;
  let input = $state<HTMLInputElement>();
  let value = $state("");

  $effect(() => {
    // El siguiente de la cola llega con el diálogo ya abierto.
    if (ws.dialog) {
      value = ws.dialog.initial;
      if (!el.open) el.showModal();
      queueMicrotask(() => input?.select());
    } else if (el.open) {
      el.close();
    }
  });
</script>

<dialog bind:this={el} aria-label={ws.dialog?.label} oncancel={(e) => { e.preventDefault(); ws.answer(null); }}>
  {#if ws.dialog}
    <form onsubmit={(e) => { e.preventDefault(); ws.answer(ws.dialog?.kind === "confirm" ? true : value); }}>
      {#if ws.dialog.kind === "prompt"}
        <label>
          {ws.dialog.label}
          <input bind:this={input} bind:value placeholder={ws.dialog.placeholder} autocomplete="off" spellcheck="false" />
        </label>
      {:else}
        <p>{ws.dialog.label}</p>
      {/if}
      <div class="btns">
        <button type="button" onclick={() => ws.answer(null)}>{t("Cancelar")}</button>
        <button type="submit" class="ok" class:danger={ws.dialog.kind === "confirm"}>{ws.dialog.okText}</button>
      </div>
    </form>
  {/if}
</dialog>

<style>
  dialog { background: var(--side); color: var(--text); border: 1px solid var(--border); border-radius: 12px; padding: 18px 20px; width: 380px; box-shadow: 0 12px 40px var(--shadow); }
  dialog::backdrop { background: var(--backdrop); }
  label { display: flex; flex-direction: column; gap: 8px; font-size: 13px; }
  p { margin: 0; font-size: 14px; line-height: 1.5; }
  input { background: var(--pane); border: 1px solid var(--field-border); border-radius: 6px; color: var(--strong); padding: 8px 10px; font: inherit; font-size: 14px; }
  input:focus { outline: none; border-color: var(--accent); }
  .btns { display: flex; justify-content: flex-end; gap: 8px; margin-top: 16px; }
  button { background: var(--raised); border: 1px solid var(--border); border-radius: 6px; padding: 5px 14px; font-size: 13px; cursor: pointer; }
  button:hover { background: var(--raised-hover); }
  .ok { background: var(--accent); border-color: var(--accent); color: var(--on-accent); }
  .ok:hover { background: var(--accent); filter: brightness(1.12); }
  .ok.danger, .ok.danger:hover { background: var(--danger); border-color: var(--danger); }
</style>