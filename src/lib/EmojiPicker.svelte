<script lang="ts">
  import { ws } from "./workspace.svelte";
  import { GROUPS, norm, keywords } from "./emojis";
  import { t } from "./i18n.svelte";

  let el: HTMLDialogElement;
  let query = $state("");
  let custom = $state("");

  const groups = $derived.by(() => {
    const q = norm(query.trim());
    return GROUPS.map((g) => ({
      name: t(g.name),
      items: g.items
        .map((e): [string, string] => [e[0], keywords(e)])
        .filter(([, k]) => !q || norm(k).includes(q) || norm(t(g.name)).includes(q)),
    })).filter((g) => g.items.length);
  });

  $effect(() => {
    if (ws.emoji && !el.open) {
      query = "";
      custom = "";
      el.showModal();
    } else if (!ws.emoji && el.open) {
      el.close();
    }
  });

  function firstGrapheme(s: string): string {
    const t = s.trim();
    if (!t) return "";
    if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
      return [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(t)][0]?.segment ?? "";
    }
    return Array.from(t)[0] ?? "";
  }

  function useCustom() {
    const e = firstGrapheme(custom);
    if (e && /\p{Extended_Pictographic}/u.test(e)) ws.answerEmoji(e);
    else custom = "";
  }
</script>

<dialog bind:this={el} aria-labelledby="emoji-title" oncancel={(ev) => { ev.preventDefault(); ws.answerEmoji(null); }}>
  {#if ws.emoji}
    <h3 id="emoji-title">{t("Elegir emoji")}</h3>
    <input class="search" bind:value={query} placeholder={t("Buscar (adn, libro, idea…)")} autocomplete="off" spellcheck="false" />
    <div class="scroll">
      {#each groups as g (g.name)}
        <h4>{g.name}</h4>
        <div class="grid">
          {#each g.items as [c, k] (c)}
            <button class="e" class:cur={c === ws.emoji.current} title={k} onclick={() => ws.answerEmoji(c)}>{c}</button>
          {/each}
        </div>
      {:else}
        <p>{t("Sin resultados")}</p>
      {/each}
    </div>
    <form class="custom" onsubmit={(ev) => { ev.preventDefault(); useCustom(); }}>
      <input bind:value={custom} placeholder={t("Pega cualquier emoji")} aria-label={t("Otro emoji")} />
      <button type="submit">{t("Usar")}</button>
    </form>
    <div class="btns">
      {#if ws.emoji.allowRemove}<button class="danger" onclick={() => ws.answerEmoji("")}>{t("Quitar icono")}</button>{/if}
      <button onclick={() => ws.answerEmoji(null)}>{t("Cancelar")}</button>
    </div>
  {/if}
</dialog>

<style>
  dialog { background: var(--side); color: var(--text); border: 1px solid var(--border); border-radius: 12px; padding: 16px 18px; width: min(420px, 92vw); box-shadow: 0 12px 40px var(--shadow); }
  dialog::backdrop { background: var(--backdrop); }
  h3 { margin: 0 0 10px; font-size: 15px; color: var(--strong); }
  h4 { margin: 12px 0 4px; font-size: 11px; letter-spacing: .06em; text-transform: uppercase; color: var(--muted); }
  input { box-sizing: border-box; background: var(--pane); border: 1px solid var(--field-border); border-radius: 6px; color: var(--strong); padding: 7px 10px; font: inherit; font-size: 13px; }
  input:focus { outline: none; border-color: var(--accent); }
  .search { width: 100%; }
  .scroll { max-height: 280px; overflow: auto; margin: 6px 0 10px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(38px, 1fr)); gap: 2px; }
  .e { font-size: 22px; height: 38px; background: none; border: 0; border-radius: 8px; cursor: pointer; }
  .e:hover { background: var(--raised-hover); }
  .e.cur { outline: 2px solid var(--accent); }
  .custom { display: flex; gap: 6px; margin-bottom: 12px; }
  .custom input { flex: 1; }
  .btns { display: flex; justify-content: flex-end; gap: 8px; }
  button:not(.e) { background: var(--raised); border: 1px solid var(--border); border-radius: 6px; padding: 5px 14px; font-size: 13px; cursor: pointer; color: inherit; }
  button:not(.e):hover { background: var(--raised-hover); }
  .danger { color: var(--danger-text); }
  p { color: var(--muted); font-size: 13px; }
</style>