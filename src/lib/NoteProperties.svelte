<script lang="ts">
  import { semantica } from "./api/semantica";
  import { ws } from "./workspace.svelte";
  import { readProps } from "./frontmatter";
  import Select from "./Select.svelte";
  import Icon from "./Icon.svelte";
  import { periodo } from "./menu";
  import { t, tError } from "./i18n.svelte";

  let tagInput = $state("");
  let sugerencias = $state<{ path: string; lista: string[]; error: string } | null>(null);
  let calculando = $state(false);

  const tab = $derived(ws.active?.kind === "note" ? ws.active : null);
  const props = $derived(readProps(tab?.content ?? ""));
  const node = $derived(tab ? ws.nodesByPath.get(tab.path) : undefined);
  const subject = $derived(node?.subject ? ws.subjectById(node.subject) : undefined);
  const term = $derived(periodo());

  const NONE = "", AUTO = "auto";
  function setSubject(v: string) {
    if (tab) void ws.assignNote(tab.path, v === AUTO ? undefined : v || null);
  }
  function setParcial(v: string) {
    if (tab && subject) void ws.assignNote(tab.path, subject.id, v || null);
  }
  function chooseIcon() {
    if (tab) ws.chooseIcon(tab.path, false, props.icono || null);
  }
  function addTag() {
    const tag = tagInput.replace(/^#/, "").replace(/,/g, " ").trim();
    tagInput = "";
    if (!tag || props.etiquetas.includes(tag)) return;
    ws.setProperty("etiquetas", [...props.etiquetas, tag]);
  }
  // Solo las de la nota a la vista y que aún no tenga.
  const sugeridas = $derived(
    sugerencias?.path === tab?.path ? (sugerencias?.lista ?? []).filter((x) => !props.etiquetas.includes(x)) : [],
  );
  async function sugerir() {
    if (!tab) return;
    const { path, content } = tab;
    sugerencias = null;
    calculando = true;
    let lista: string[] = [], error = "";
    try {
      lista = await semantica.etiquetas(path, content);
      if (!lista.length) error = t("No hay sugerencias para esta nota.");
    } catch (e) {
      error = tError(e);
    }
    calculando = false;
    if (tab?.path === path && tab.content === content) sugerencias = { path, lista, error };
  }
  const addSugeridas = (tags: string[]) => ws.setProperty("etiquetas", [...props.etiquetas, ...tags]);
  const removeTag = (tag: string) => ws.setProperty("etiquetas", props.etiquetas.filter((x) => x !== tag));
</script>

{#if tab}
  <div class="props">
    <header>{t("Propiedades")}</header>
    <div class="body">
      <div class="iconrow">
        {#if props.icono}
          <button class="bigicon" onclick={chooseIcon} title={t("Cambiar icono")} aria-label={t("Cambiar icono")}>{props.icono}</button>
        {:else}
          <button class="addicon" onclick={chooseIcon}><Icon name="smile" size={15} />{t("Añadir icono")}</button>
        {/if}
      </div>

      {#if ws.has("asignaturas")}
        <div class="field">
          <span class="k">{t("Asignatura")}</span>
          <Select
            value={subject?.id ?? NONE}
            label={t("Asignatura")}
            options={[
              { value: NONE, label: t("Sin asignatura") },
              ...ws.subjects.map((s) => ({ value: s.id, label: s.nombre })),
              ...(props.asignatura ? [{ value: AUTO, label: t("Según la carpeta") }] : []),
            ]}
            onchange={setSubject}
          />
        </div>

        <div class="field">
          <span class="k">{term.uno}</span>
          <Select
            value={node?.parcial ?? NONE}
            disabled={!subject}
            label={term.uno}
            options={[{ value: NONE, label: t("Ninguno") }, ...(subject?.parciales ?? []).map((p) => ({ value: p.id, label: p.nombre }))]}
            onchange={setParcial}
          />
        </div>
      {/if}

      <div class="field">
        <span class="k">{t("Fecha")}</span>
        <input type="date" aria-label={t("Fecha")} value={props.fecha} onchange={(e) => ws.setProperty("fecha", e.currentTarget.value || null)} />
      </div>

      <div class="field">
        <span class="k">{t("Letra de la nota")}</span>
        <Select
          value={props.fuente}
          label={t("Letra de la nota")}
          options={[{ value: "", label: t("La de la bóveda") }, { value: "display", label: "Inter Display" }, { value: "serif", label: "Serif" }]}
          onchange={(v) => ws.setProperty("fuente", v || null)}
        />
      </div>

      {#if ws.has("etiquetas")}
        <div class="field">
          <span class="k">{t("Etiquetas")}</span>
          <div class="tags">
            {#each props.etiquetas as tag (tag)}
              <span class="tag">#{tag}<button aria-label={t("Quitar etiqueta {tag}", { tag })} title={t("Quitar etiqueta")} onclick={() => removeTag(tag)}><Icon name="x" size={11} /></button></span>
            {/each}
            <input
              class="taginput"
              aria-label={t("Añadir etiqueta")}
              placeholder={t("Añadir…")}
              bind:value={tagInput}
              onkeydown={(e) => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); addTag(); } }}
            />
          </div>
          <button class="addicon sugerir" disabled={calculando} onclick={sugerir}>{calculando ? t("Calculando…") : t("Sugerir etiquetas")}</button>
          {#if sugeridas.length}
            <div class="tags">
              {#each sugeridas as tag (tag)}
                <button class="tag sugerida" aria-label={t("Añadir etiqueta {tag}", { tag })} onclick={() => addSugeridas([tag])}>#{tag} +</button>
              {/each}
              <button class="addicon" onclick={() => addSugeridas(sugeridas)}>{t("Añadir todas")}</button>
            </div>
          {/if}
          {#if sugerencias?.error && sugerencias.path === tab.path}<span class="k" role="status">{sugerencias.error}</span>{/if}
        </div>
      {/if}
    </div>
  </div>
{/if}

<style>
  .props { display: flex; flex-direction: column; height: 100%; min-height: 0; min-width: 0; }
  header { padding: 12px 14px 6px; font-size: 13px; font-weight: 600; color: var(--strong); flex-shrink: 0; }
  .body { flex: 1; min-height: 0; overflow-y: auto; overflow-x: hidden; padding: 4px 14px 16px; display: flex; flex-direction: column; gap: 14px; }

  .iconrow { min-height: 28px; }
  .bigicon { font-size: 48px; line-height: 1; background: none; border: 0; cursor: pointer; padding: 4px 6px; border-radius: 12px; }
  .bigicon:hover { background: var(--raised); }
  .addicon { display: inline-flex; align-items: center; gap: 6px; background: none; border: 0; color: var(--muted); font-size: 12px; cursor: pointer; padding: 4px 6px; border-radius: 6px; }
  .addicon:hover { background: var(--raised); color: var(--strong); }

  .field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
  .k { font-size: 12px; color: var(--muted); }
  input { min-width: 0; background-color: transparent; border: 1px solid var(--field-border); border-radius: 6px; color: var(--text); font-size: 13px; padding: 4px 8px; }
  input[type="date"] { width: 100%; box-sizing: border-box; }
  input:hover { background-color: var(--raised); }
  input:focus { outline: none; border-color: var(--accent); background-color: var(--raised); }
  .tags { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
  .tag { display: inline-flex; align-items: center; gap: 4px; background: var(--raised); border-radius: 10px; padding: 1px 4px 1px 9px; font-size: 12px; }
  .tag button { display: grid; place-items: center; width: 24px; height: 24px; background: none; border: 0; color: var(--muted); cursor: pointer; padding: 0; }
  .tag button:hover { color: var(--strong); }
  .sugerir { align-self: flex-start; }
  .sugerida { min-height: 24px; padding: 1px 9px; border: 1px dashed var(--field-border); color: var(--text); cursor: pointer; }
  .sugerida:hover { border-color: var(--accent); }
  .taginput { flex: 1; min-width: 80px; }
</style>
