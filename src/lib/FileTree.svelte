<script lang="ts">
  import FileTree from "./FileTree.svelte";
  import { ws } from "./workspace.svelte";
  import { contextmenu, nodeMenu, popup } from "./menu";
  import { dragsource } from "./dnd";
  import type { Node } from "./api";
  import Icon from "./Icon.svelte";
  import { t } from "./i18n.svelte";
  import { ICONS, isNote, kindOf } from "./fileKinds";

  let { nodes, depth = 0 }: { nodes: Node[]; depth?: number } = $props();
  const parentOf = (p: string) => p.slice(0, p.lastIndexOf("/"));
  const info = (n: Node) => ({ path: n.path, label: n.name.replace(/\.md$/, "") });
</script>

{#each nodes as n (n.path)}
  {@const fav = ws.favorites.includes(n.path)}
  <div
    class="row"
    class:active={n.path === ws.activePath}
    class:selected={n.is_dir && n.path === ws.selectedDir}
    class:drop={n.is_dir && n.path === ws.dropTarget}
    data-dropdir={n.is_dir ? n.path : parentOf(n.path)}
    style:padding-left="{depth * 14 + 8}px"
  >
    <button
      class="name"
      class:file={!n.is_dir}
      aria-expanded={n.is_dir ? !!ws.expanded[n.path] : undefined}
      use:contextmenu={() => nodeMenu(n, depth)}
      use:dragsource={() => info(n)}
      onclick={() => { if (n.is_dir) { ws.expanded[n.path] = !ws.expanded[n.path]; ws.selectedDir = n.path; } else ws.open(n.path); }}
    >
      {#if n.is_dir}<span class="chev"><Icon name={ws.expanded[n.path] ? "down" : "right"} size={14} /></span>{/if}
      {#if n.icon}<span class="emoji">{n.icon}</span>{:else if !n.is_dir && !isNote(n.name)}<span class="kind"><Icon name={ICONS[kindOf(n.name)]} size={13} /></span>{/if}{n.is_dir ? n.name : n.name.replace(/\.md$/, "")}
    </button>
    {#if ws.has("favoritos")}
      <button class="icon-btn sm act" class:fav title={fav ? t("Quitar de favoritos") : t("Añadir a favoritos")} aria-label={fav ? t("Quitar de favoritos") : t("Añadir a favoritos")} onclick={() => ws.toggleFavorite(n.path)}><Icon name="star" size={13} fill={fav} /></button>
    {/if}
    {#if n.is_dir}
      <button class="icon-btn sm act" title={t("Nueva nota")} aria-label={t("Nueva nota en {nombre}", { nombre: n.name })} onclick={() => { ws.expanded[n.path] = true; ws.newNote(n.path); }}><Icon name="note" size={14} /></button>
      <button class="icon-btn sm act" title={t("Más acciones")} aria-label={t("Más acciones de {nombre}", { nombre: n.name })} onclick={(e) => popup(e, nodeMenu(n, depth))}><Icon name="more" size={14} /></button>
    {/if}
  </div>
  {#if n.is_dir && ws.expanded[n.path]}
    <FileTree nodes={n.children} depth={depth + 1} />
  {/if}
{/each}

<style>
  .row { display: flex; align-items: center; gap: 2px; min-height: 28px; padding-right: 6px; }
  .row:hover { background: var(--hover); }
  .row.selected { background: var(--raised); }
  .row.active { background: var(--active); }
  .row.drop { background: rgba(0, 120, 212, .35); outline: 1px solid var(--accent); outline-offset: -1px; }
  .name { flex: 1; min-width: 0; text-align: left; background: none; border: 0; cursor: pointer; font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding: 3px 0; }
  .file { padding-left: 18px; }
  .chev { display: inline-block; width: 18px; color: var(--muted); vertical-align: -2px; }
  .emoji { margin-right: 6px; }
  .kind { display: inline-block; margin-right: 6px; color: var(--muted); vertical-align: -2px; }
  .act { opacity: 0; }
  .act.fav { opacity: 1; color: var(--star); }
  .row:hover .act, .row:focus-within .act { opacity: 1; }
</style>
