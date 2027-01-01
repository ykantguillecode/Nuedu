<script lang="ts">
  // Guardar un artículo: buscar, revisar, elegir sitio y crear la nota.
  import { api, type Node } from "./api";
  import { articulos, type Articulo } from "./api/articulos";
  import { buscarArticulo, notaArticulo } from "./features/articulos";
  import { t, tError } from "./i18n.svelte";
  import Select from "./Select.svelte";
  import { sanitizeName, ws } from "./workspace.svelte";

  let el: HTMLDialogElement;
  let input = $state<HTMLInputElement>();
  let entrada = $state("");
  let articulo = $state<Articulo | null>(null);
  let existente = $state<string | null>(null);
  let dir = $state("");
  let asignatura = $state("");
  let busy = $state(false);
  let error = $state("");
  // Descarta las respuestas que llegan tras cerrar o cambiar la búsqueda.
  let turn = 0;

  const folders = $derived.by(() => {
    const walk = (nodes: Node[], depth: number): { value: string; label: string }[] =>
      nodes.filter((n) => n.is_dir).flatMap((n) => [
        { value: n.path, label: "\u00a0\u00a0".repeat(depth) + n.name },
        ...walk(n.children, depth + 1),
      ]);
    return [{ value: ws.vaultRoot ?? "", label: t("(Carpeta raíz)") }, ...walk(ws.tree, 1)];
  });
  const materias = $derived([
    { value: "", label: t("Según la carpeta") },
    ...ws.subjects.map((s) => ({ value: s.nombre, label: s.nombre })),
  ]);

  function reset() {
    turn++;
    articulo = null;
    existente = null;
    error = "";
    busy = false;
  }

  $effect(() => {
    if (ws.paper && !el.open) {
      reset();
      entrada = "";
      asignatura = "";
      dir = ws.paper.dir ?? ws.targetDir ?? "";
      el.showModal();
      queueMicrotask(() => input?.focus());
    } else if (!ws.paper && el.open) {
      el.close();
    }
  });

  function close() {
    turn++;
    ws.paper = null;
  }

  async function search() {
    if (!entrada.trim() || busy) return;
    reset();
    const mine = turn;
    busy = true;
    try {
      const found = await articulos.paperFetch(entrada);
      const note = await buscarArticulo(found);
      if (mine !== turn) return;
      articulo = found;
      existente = note;
    } catch (e) {
      if (mine === turn) error = tError(e);
    }
    if (mine === turn) busy = false;
  }

  async function save() {
    if (!articulo || busy) return;
    busy = true;
    try {
      const title = sanitizeName(articulo.titulo) || "articulo";
      const path = await api.noteAdd(dir, title, notaArticulo($state.snapshot(articulo), asignatura));
      close();
      await ws.refresh();
      ws.expanded[dir] = true;
      await ws.open(path);
    } catch (e) {
      error = tError(e);
      ws.status = error;
    }
    busy = false;
  }

  async function openExisting() {
    const path = existente!;
    close();
    await ws.open(path);
  }
</script>

<dialog bind:this={el} aria-labelledby="paper-title" oncancel={(e) => { e.preventDefault(); close(); }}>
  {#if ws.paper}
    <h3 id="paper-title">{t("Guardar artículo")}</h3>
    <form onsubmit={(e) => { e.preventDefault(); void search(); }}>
      <input
        bind:this={input} bind:value={entrada} oninput={reset}
        aria-label={t("DOI, PMID o enlace")} placeholder={t("DOI, PMID o enlace")}
        autocomplete="off" spellcheck="false"
      />
      <button class="btn" class:primary={!articulo} type="submit" disabled={busy || !entrada.trim()}>{t("Buscar")}</button>
    </form>

    <div aria-live="polite">
      {#if error}
        <p class="error">{error}</p>
      {:else if busy && !articulo}
        <p>{t("Buscando…")}</p>
      {:else if !articulo}
        <p>{t("Los datos se piden a doi.org y PubMed solo al pulsar «Buscar».")}</p>
      {/if}
    </div>

    {#if articulo}
      <section>
        <h4>{articulo.titulo}</h4>
        <p>{[articulo.autores.join(", "), articulo.revista, articulo.anio].filter(Boolean).join(" · ")}</p>
        <p class="abstract">{articulo.resumen ?? t("Sin resumen disponible")}</p>
      </section>
      {#if existente}
        <div class="exists">
          <span>{t("Ya tienes una nota de este artículo.")}</span>
          <button class="btn" onclick={openExisting}>{t("Abrir")}</button>
        </div>
      {/if}
      <div class="fields">
        <span>{t("Carpeta")}</span>
        <Select label={t("Carpeta")} value={dir} options={folders} onchange={(v) => (dir = v)} />
        {#if ws.config?.funciones.asignaturas !== false && ws.subjects.length}
          <span>{t("Asignatura")}</span>
          <Select label={t("Asignatura")} value={asignatura} options={materias} onchange={(v) => (asignatura = v)} />
        {/if}
      </div>
    {/if}

    <div class="btns">
      <button class="btn" onclick={close}>{t("Cancelar")}</button>
      {#if articulo}
        <button class="btn" class:primary={!existente} disabled={busy} onclick={save}>{existente ? t("Crear otra nota") : t("Guardar")}</button>
      {/if}
    </div>
  {/if}
</dialog>

<style>
  dialog { width: min(520px, calc(100vw - 32px)); max-height: calc(100vh - 32px); box-sizing: border-box; background: var(--side); color: var(--text); border: 1px solid var(--border); border-radius: 12px; padding: 18px 20px; box-shadow: 0 12px 40px var(--shadow); }
  dialog::backdrop { background: var(--backdrop); }
  h3 { margin: 0 0 10px; font-size: 15px; color: var(--strong); }
  h4 { margin: 0 0 4px; font-size: 14px; line-height: 1.4; color: var(--strong); }
  form { display: flex; gap: 8px; }
  input { flex: 1; min-width: 0; background: var(--pane); border: 1px solid var(--field-border); border-radius: 7px; color: var(--strong); padding: 6px 10px; font: inherit; font-size: 13px; }
  input:focus { outline: none; border-color: var(--accent); }
  p { margin: 10px 0 0; font-size: 13px; color: var(--muted); line-height: 1.5; }
  .error { color: var(--danger); }
  section { margin-top: 14px; padding: 12px 14px; background: var(--pane); border: 1px solid var(--border); border-radius: 10px; }
  section p { margin-top: 4px; font-size: 12px; }
  .abstract { max-height: 130px; overflow: auto; white-space: pre-line; color: var(--text); }
  .exists { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 12px; font-size: 13px; }
  .fields { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; gap: 6px 14px; margin-top: 12px; font-size: 13px; }
  .btns { display: flex; justify-content: flex-end; gap: 8px; margin-top: 16px; }
</style>
