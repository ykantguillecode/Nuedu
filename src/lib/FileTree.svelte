<script lang="ts">
  import FileTree from "./FileTree.svelte";
  import { ws } from "./workspace.svelte";
  import { contextmenu, nodeMenu } from "./menu";
  import { dragsource } from "./dnd";
  import type { Node } from "./api";

  let { nodes, depth = 0 }: { nodes: Node[]; depth?: number } = $props();
  const dirLabel = $derived(depth === 0 ? "parcial" : "carpeta");
  const parentOf = (p: string) => p.slice(0, p.lastIndexOf("/"));
  const info = (n: Node) => ({ path: n.path, label: n.name.replace(/\.md$/, "") });
</script>

{#each nodes as n (n.path)}
  <div
    class="row"
    class:active={n.path === ws.activePath}
    class:selected={n.is_dir && n.path === ws.selectedDir}
    class:drop={n.is_dir && n.path === ws.dropTarget}
    data-dropdir={n.is_dir ? n.path : parentOf(n.path)}
    style:padding-left="{depth * 14 + 8}px"
  >
    {#if n.is_dir}
      <button
        class="name"
        use:contextmenu={() => nodeMenu(n, depth)}
        use:dragsource={() => info(n)}
        onclick={() => { ws.expanded[n.path] = !ws.expanded[n.path]; ws.selectedDir = n.path; }}
      >
        <span class="chev">{ws.expanded[n.path] ? "▾" : "▸"}</span>{n.name}
      </button>
      <span class="actions">
        {#if depth === 0}
          <button title="Inicio de la asignatura" onclick={() => ws.openHome(n.path)}>🏠</button>
        {/if}
        <button title={ws.favorites.includes(n.path) ? "Quitar de favoritos" : "Añadir a favoritos"} aria-label={ws.favorites.includes(n.path) ? "Quitar de favoritos" : "Añadir a favoritos"} onclick={(e) => { e.stopPropagation(); ws.toggleFavorite(n.path); }}>{ws.favorites.includes(n.path) ? "★" : "☆"}</button>
        <button title={`Nuevo ${dirLabel}`} onclick={() => { ws.expanded[n.path] = true; ws.newDir(n); }}>📁</button>
        <button title="Nueva nota" onclick={() => { ws.expanded[n.path] = true; ws.newNote(n.path); }}>📝</button>
        <button title="Importar PDF aquí" onclick={() => { ws.expanded[n.path] = true; ws.importPdf(n.path); }}>📄</button>
      </span>
    {:else}
      <button
        class="name file"
        use:contextmenu={() => nodeMenu(n, depth)}
        use:dragsource={() => info(n)}
        onclick={() => ws.open(n.path)}
      >{n.name.replace(/\.md$/, "")}</button>
      <span class="actions">
        <button title={ws.favorites.includes(n.path) ? "Quitar de favoritos" : "Añadir a favoritos"} aria-label={ws.favorites.includes(n.path) ? "Quitar de favoritos" : "Añadir a favoritos"} onclick={() => ws.toggleFavorite(n.path)}>{ws.favorites.includes(n.path) ? "★" : "☆"}</button>
      </span>
    {/if}
  </div>
  {#if n.is_dir && ws.expanded[n.path]}
    <FileTree nodes={n.children} depth={depth + 1} />
  {/if}
{/each}

<style>
  .row { display: flex; align-items: center; justify-content: space-between; height: 26px; padding-right: 6px; }
  .row:hover { background: var(--hover); }
  .row.selected { background: #26292d; }
  .row.active { background: var(--active); }
  .row.drop { background: rgba(0, 120, 212, .35); outline: 1px solid var(--accent); outline-offset: -1px; }
  .name { flex: 1; min-width: 0; text-align: left; background: none; border: 0; color: inherit; cursor: pointer; font: inherit; font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding: 0; }
  .file { padding-left: 16px; }
  .chev { display: inline-block; width: 16px; color: var(--muted); }
  .actions { display: none; gap: 2px; }
  .row:hover .actions { display: flex; }
  .actions button { background: none; border: 0; cursor: pointer; font-size: 12px; padding: 2px 3px; border-radius: 4px; }
  .actions button:hover { background: #3a3d41; }
</style>