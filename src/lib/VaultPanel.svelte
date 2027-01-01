<script lang="ts">
  import { api, type SearchResult } from "./api";
  import { semantica, type Parecida } from "./api/semantica";
  import { findNode, ws } from "./workspace.svelte";
  import Icon from "./Icon.svelte";
  import { t, tError } from "./i18n.svelte";

  let { mode }: { mode: "search" | "favorites" | "tags" } = $props();
  let query = $state("");
  let selectedTag = $state<string | null>(null);
  let results = $state<SearchResult[]>([]);
  let parecidas = $state<Parecida[]>([]);
  let pensando = $state(false);
  let errorSemantica = $state("");
  let loading = $state(false);
  let error = $state("");
  let requestId = 0;

  const tags = $derived([...new Set(results.flatMap((result) => result.tags))].sort((a, b) => a.localeCompare(b)));
  const visibleResults = $derived(selectedTag ? results.filter((result) => result.tags.some((tag) => tag.toLowerCase() === selectedTag!.toLowerCase())) : results);

  $effect(() => {
    const currentMode = mode;
    const currentQuery = query.trim();
    const id = ++requestId;
    parecidas = [];
    pensando = false;
    errorSemantica = "";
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
        if (id !== requestId) return;
        results = found;
        if (currentMode === "search") void buscarParecidas(currentQuery, id);
      } catch (e) {
        if (id === requestId) error = tError(e);
      } finally {
        if (id === requestId) loading = false;
      }
    }, currentMode === "search" ? 250 : 0);
    return () => clearTimeout(timer);
  });

  /** Va después de lo literal, que no espera al modelo. */
  async function buscarParecidas(q: string, id: number) {
    pensando = true;
    try {
      const found = await semantica.buscar(q);
      if (id === requestId) parecidas = found.filter((p) => !results.some((r) => r.path === p.path));
    } catch (e) {
      if (id === requestId) errorSemantica = tError(e);
    } finally {
      if (id === requestId) pensando = false;
    }
  }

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

{#if mode === "search"}
  <div class="searchbox">
    <Icon name="search" size={15} />
    <input bind:value={query} placeholder={t("Buscar en la bóveda…")} aria-label={t("Buscar en la bóveda")} />
  </div>
{:else if mode === "tags"}
  <div class="tag-list">
    {#if tags.length === 0 && !loading}<p class="empty">{t("No hay etiquetas en las notas.")}</p>{/if}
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
          <strong><Icon name={node.is_dir ? "files" : "file"} size={13} /> {node.name.replace(/\.md$/, "")}</strong>
          <span class="path">{ws.vaultRoot ? node.path.slice(ws.vaultRoot.length + 1) : node.path}</span>
        </button>
        <button class="star" title={t("Quitar de favoritos")} aria-label={t("Quitar {nombre} de favoritos", { nombre: node.name })} onclick={() => ws.toggleFavorite(node.path)}><Icon name="star" size={15} fill /></button>
      </div>
    {:else}
      <p class="empty">{t("Aún no hay favoritos. Márcalos con la estrella de cada nota.")}</p>
    {/each}
  {:else if loading}
    <p class="empty">{mode === "search" ? t("Buscando…") : t("Cargando etiquetas…")}</p>
  {:else if error}
    <p class="empty error">{error}</p>
  {:else if mode === "search" && !query.trim()}
    <p class="empty">{t("Escribe para buscar en todas las notas.")}</p>
  {:else if mode === "search" && results.length === 0 && (pensando || parecidas.length || errorSemantica)}
    {#if pensando}<p class="empty">{t("Buscando…")}</p>{/if}
  {:else if mode === "search" && results.length === 0}
    <p class="empty">{t("No se encontraron notas.")}</p>
  {:else if mode === "tags" && !selectedTag}
    <p class="empty">{t("Selecciona una etiqueta para ver sus notas.")}</p>
  {:else if visibleResults.length === 0}
    <p class="empty">{t("No hay notas con esta etiqueta.")}</p>
  {:else}
    {#each visibleResults as result (result.path)}
      <div class="item">
        <button class="result" onclick={() => openResult(result.path, result.is_dir)}>
          <strong>{result.name}</strong>
          {#if result.excerpt}<span class="excerpt">{result.excerpt}</span>{/if}
          <span class="path">{ws.vaultRoot ? result.path.slice(ws.vaultRoot.length + 1) : result.path}</span>
        </button>
        {#if ws.has("favoritos")}
        <button class="star" class:on={ws.favorites.includes(result.path)} title={ws.favorites.includes(result.path) ? t("Quitar de favoritos") : t("Añadir a favoritos")} aria-label={ws.favorites.includes(result.path) ? t("Quitar de favoritos") : t("Añadir a favoritos")} onclick={() => ws.toggleFavorite(result.path)}><Icon name="star" size={15} fill={ws.favorites.includes(result.path)} /></button>
        {/if}
      </div>
    {/each}
  {/if}
  {#if mode === "search" && !loading}
    {#if parecidas.length}
      <h3>{t("Por significado")}</h3>
      {#each parecidas as p (p.path)}
        <div class="item">
          <button class="result" onclick={() => openResult(p.path, false)}>
            <strong>{p.name}</strong>
            {#if p.excerpt}<span class="excerpt">{p.excerpt}</span>{/if}
            <span class="path">{ws.vaultRoot ? p.path.slice(ws.vaultRoot.length + 1) : p.path}</span>
          </button>
        </div>
      {/each}
    {/if}
    {#if errorSemantica}<p class="empty error">{errorSemantica}</p>{/if}
  {/if}
</div>

<style>
  .searchbox { display: flex; align-items: center; gap: 6px; margin: 0 10px 10px; padding: 0 8px; border: 1px solid var(--field-border); border-radius: 6px; color: var(--muted); }
  .searchbox:focus-within { border-color: var(--accent); box-shadow: 0 0 0 1px var(--accent); }
  .searchbox input { min-width: 0; flex: 1; padding: 7px 2px; border: 0; outline: 0; color: var(--text); background: transparent; font: inherit; font-size: 12px; }
  .tag-list { display: flex; flex-wrap: wrap; gap: 5px; padding: 4px 10px 10px; }
  .tag { border: 1px solid var(--border); border-radius: 12px; padding: 3px 8px; color: var(--text); background: transparent; cursor: pointer; font: inherit; font-size: 12px; }
  .tag:hover, .tag.chosen { background: var(--accent); color: var(--on-accent); }
  .results { flex: 1; min-height: 0; overflow: auto; padding: 0 6px 12px; }
  .item { display: flex; align-items: center; min-height: 32px; border-radius: 5px; }
  .item:hover { background: var(--hover); }
  .result { display: flex; flex-direction: column; flex: 1; min-width: 0; padding: 5px 8px; text-align: left; color: inherit; background: transparent; border: 0; cursor: pointer; font: inherit; font-size: 12px; }
  h3 { margin: 10px 8px 4px; font-size: 11px; font-weight: 600; color: var(--muted); }
  .result strong { font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .excerpt, .path { margin-top: 3px; color: var(--muted); font-size: 11px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .star { padding: 4px 8px; background: transparent; border: 0; color: var(--muted); cursor: pointer; }
  .star:hover, .star.on { color: var(--star); }
  .empty { padding: 10px 8px; color: var(--muted); font-size: 12px; line-height: 1.5; }
  .error { color: var(--danger-text); overflow-wrap: anywhere; }
</style>
