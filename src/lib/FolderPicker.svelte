<script lang="ts">
  import { ws } from "./workspace.svelte";
  import type { Node } from "./api";
  import Icon from "./Icon.svelte";
  import { t } from "./i18n.svelte";

  type Opt = { path: string; label: string; depth: number; disabled: boolean };
  let el: HTMLDialogElement;
  let query = $state("");

  function flatten(nodes: Node[], depth: number, moved: string, parent: string): Opt[] {
    return nodes
      .filter((n) => n.is_dir && n.path !== moved && !n.path.startsWith(moved + "/"))
      .flatMap((n) => [
        { path: n.path, label: n.name, depth, disabled: n.path === parent },
        ...flatten(n.children, depth + 1, moved, parent),
      ]);
  }

  const options = $derived.by(() => {
    const p = ws.picker;
    if (!p || !ws.vaultRoot) return [] as Opt[];
    const parent = p.path.slice(0, p.path.lastIndexOf("/"));
    const root: Opt = { path: ws.vaultRoot, label: t("(Carpeta raíz)"), depth: 0, disabled: parent === ws.vaultRoot };
    const all = [root, ...flatten(ws.tree, 1, p.path, parent)];
    const q = query.trim().toLowerCase();
    return q ? all.filter((o) => o.label.toLowerCase().includes(q)) : all;
  });

  $effect(() => {
    if (ws.picker && !el.open) {
      query = "";
      el.showModal();
    } else if (!ws.picker && el.open) {
      el.close();
    }
  });
</script>

<dialog bind:this={el} aria-labelledby="folder-title" oncancel={(e) => { e.preventDefault(); ws.answerPicker(null); }}>
  {#if ws.picker}
    <h3 id="folder-title">{t("Mover a…")}</h3>
    <input bind:value={query} placeholder={t("Buscar carpeta")} autocomplete="off" spellcheck="false" />
    <div class="list">
      {#each options as o (o.path)}
        <button disabled={o.disabled} style:padding-left="{o.depth * 16 + 10}px" onclick={() => ws.answerPicker(o.path)}>
          {#if o.depth}<Icon name="files" size={14} /> {/if}{o.label}
        </button>
      {:else}
        <p>{t("Sin resultados")}</p>
      {/each}
    </div>
    <div class="btns"><button onclick={() => ws.answerPicker(null)}>{t("Cancelar")}</button></div>
  {/if}
</dialog>

<style>
  dialog { background: var(--side); color: var(--text); border: 1px solid var(--border); border-radius: 12px; padding: 18px 20px; width: 420px; box-shadow: 0 12px 40px var(--shadow); }
  dialog::backdrop { background: var(--backdrop); }
  h3 { margin: 0 0 10px; font-size: 15px; color: var(--strong); }
  input { width: 100%; box-sizing: border-box; background: var(--pane); border: 1px solid var(--field-border); border-radius: 6px; color: var(--strong); padding: 7px 10px; font: inherit; font-size: 13px; }
  input:focus { outline: none; border-color: var(--accent); }
  .list { margin: 10px 0; max-height: 300px; overflow: auto; display: flex; flex-direction: column; }
  .list button { text-align: left; background: none; border: 0; color: inherit; height: 28px; font-size: 13px; cursor: pointer; border-radius: 5px; }
  .list button:hover:not(:disabled) { background: var(--accent); color: var(--on-accent); }
  .list button:disabled { opacity: .35; cursor: default; }
  p { color: var(--muted); font-size: 13px; padding: 8px 10px; }
  .btns { display: flex; justify-content: flex-end; }
  .btns button { background: var(--raised); border: 1px solid var(--border); border-radius: 6px; padding: 5px 14px; font-size: 13px; cursor: pointer; color: inherit; }
</style>