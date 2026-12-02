<script lang="ts">
  import { api, type SearchResult } from "./api";
  import { findNode, ws } from "./workspace.svelte";

  let { mode }: { mode: "search" | "favorites" | "tags" } = $props();
  let query = $state("");
  let selectedTag = $state<string | null>(null);
  let results = $state<SearchResult[]>([]);
  let loading = $state(false);
  let error = $state("");
  let requestId = 0;

  const title = $derived(mode === "search" ? "BÚSQUEDA" : mode === "favorites" ? "FAVORITOS" : "ETIQUETAS");
  const tags = $derived([...new Set(results.flatMap((result) => result.tags))].sort((a, b) => a.localeCompare(b)));
  const visibleResults = $derived(selectedTag ? results.filter((result) => result.tags.some((tag) => tag.toLowerCase() === selectedTag!.toLowerCase())) : results);

  $effect(() => {
    const currentMode = mode;
    const currentQuery = query.trim();
    const id = ++requestId;
    if (currentMode === "favorites" || (currentMode === "search" && !currentQuery)) {
      results = [];
      loading = false;
      error = "";
      return;
    }
    loading = true;
    error = "";
    const timer = setTimeout(async () => {
      try {
        const found = await api.searchVault(currentMode === "tags" ? "" : currentQuery);
        if (id === requestId) results = found;
      } catch (e) {
        if (id === requestId) error = String(e);
      } finally {
        if (id === requestId) loading = false;
      }
    }, currentMode === "search" ? 250 : 0);
    return () => clearTimeout(timer);
  });

  function openResult(path: string, isDir: boolean) {
    if (!isDir) {
      void ws.open(path);
      return;
    }
    ws.selectedDir = path;
    ws.expanded[path] = true;
  }

  function favoriteNodes() {
    return ws.favorites.map((path) => findNode(ws.tree, path)).filter((node) => node !== null);
  }
</script>

<header>{title}{ws.vaultRoot ? ` · ${ws.vaultName}` : ""}</header>
{#if mode === "search"}
  <div class="searchbox">
    <input bind:value={query} placeholder="Buscar en la bóveda…" aria-label="Buscar en la bóveda" />
    <span>⌕</span>
  </div>
{:else if mode === "tags"}
  <div class="tag-list">
    {#if tags.length === 0 && !loading}<p class="empty">No hay etiquetas en las notas.</p>{/if}
    {#each tags as tag (tag)}
      <button class:chosen={selectedTag === tag} class="tag" onclick={() => selectedTag = selectedTag === tag ? null : tag}>#{tag}</button>
    {/each}
  </div>
{/if}

<div class="results">
  {#if mode === "favorites"}
    {#each favoriteNodes() as node (node.path)}
      <div class="item">
        <button class="result" onclick={() => openResult(node.path, node.is_dir)}>
          <strong>{node.is_dir ? "▸ " : "▤ "}{node.name.replace(/\.md$/, "")}</strong>
          <span class="path">{ws.vaultRoot ? node.path.slice(ws.vaultRoot.length + 1) : node.path}</span>
        </button>
        <button class="star" title="Quitar de favoritos" aria-label="Quitar {node.name} de favoritos" onclick={() => ws.toggleFavorite(node.path)}>★</button>
      </div>
    {:else}
      <p class="empty">Aún no hay favoritos. Márcalos con ☆ desde búsqueda o etiquetas.</p>
    {/each}
  {:else if loading}
    <p class="empty">{mode === "search" ? "Buscando…" : "Cargando etiquetas…"}</p>
  {:else if error}
    <p class="empty error">{error}</p>
  {:else if mode === "search" && !query.trim()}
    <p class="empty">Escribe para buscar en todas las notas.</p>
  {:else if mode === "search" && results.length === 0}
    <p class="empty">No se encontraron notas.</p>
  {:else if mode === "tags" && !selectedTag}
    <p class="empty">Selecciona una etiqueta para ver sus notas.</p>
  {:else if visibleResults.length === 0}
    <p class="empty">No hay notas con esta etiqueta.</p>
  {:else}
    {#each visibleResults as result (result.path)}
      <div class="item">
        <button class="result" onclick={() => openResult(result.path, result.is_dir)}>
          <strong>{result.name}</strong>
          {#if result.excerpt}<span class="excerpt">{result.excerpt}</span>{/if}
          <span class="path">{ws.vaultRoot ? result.path.slice(ws.vaultRoot.length + 1) : result.path}</span>
        </button>
        <button class="star" class:on={ws.favorites.includes(result.path)} title={ws.favorites.includes(result.path) ? "Quitar de favoritos" : "Añadir a favoritos"} aria-label={ws.favorites.includes(result.path) ? "Quitar de favoritos" : "Añadir a favoritos"} onclick={() => ws.toggleFavorite(result.path)}>{ws.favorites.includes(result.path) ? "★" : "☆"}</button>
      </div>
    {/each}
  {/if}
</div>

<style>
  header { padding: 10px 14px 6px; font-size: 11px; letter-spacing: .06em; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; flex-shrink: 0; }
  .searchbox { display: flex; align-items: center; margin: 5px 10px 10px; padding: 0 8px; border: 1px solid var(--border); border-radius: 6px; color: var(--muted); }
  .searchbox input { min-width: 0; flex: 1; padding: 7px 2px; border: 0; outline: 0; color: var(--text); background: transparent; font: inherit; font-size: 12px; }
  .tag-list { display: flex; flex-wrap: wrap; gap: 5px; padding: 4px 10px 10px; }
  .tag { border: 1px solid var(--border); border-radius: 12px; padding: 3px 8px; color: var(--text); background: transparent; cursor: pointer; font: inherit; font-size: 12px; }
  .tag:hover, .tag.chosen { background: var(--accent); color: white; }
  .results { flex: 1; min-height: 0; overflow: auto; padding: 0 6px 12px; }
  .item { display: flex; align-items: center; min-height: 32px; border-radius: 5px; }
  .item:hover { background: var(--hover); }
  .result { display: flex; flex-direction: column; flex: 1; min-width: 0; padding: 5px 8px; text-align: left; color: inherit; background: transparent; border: 0; cursor: pointer; font: inherit; font-size: 12px; }
  .result strong { font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .excerpt, .path { margin-top: 3px; color: var(--muted); font-size: 11px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .star { padding: 4px 8px; background: transparent; border: 0; color: var(--muted); cursor: pointer; }
  .star:hover, .star.on { color: #e5b94b; }
  .empty { padding: 10px 8px; color: var(--muted); font-size: 12px; line-height: 1.5; }
  .error { color: #ff8c8c; overflow-wrap: anywhere; }
</style>
