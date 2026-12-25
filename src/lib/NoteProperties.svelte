<script lang="ts">
  import { ws } from "./workspace.svelte";
  import { readProps } from "./frontmatter";
  import Select from "./Select.svelte";
  import Icon from "./Icon.svelte";
  import { periodo } from "./menu";

  let tagInput = $state("");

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
    const t = tagInput.replace(/^#/, "").replace(/,/g, " ").trim();
    tagInput = "";
    if (!t || props.etiquetas.includes(t)) return;
    ws.setProperty("etiquetas", [...props.etiquetas, t]);
  }
  const removeTag = (t: string) => ws.setProperty("etiquetas", props.etiquetas.filter((x) => x !== t));
</script>

{#if tab}
  <div class="props">
    <header>Propiedades</header>
    <div class="body">
      <div class="iconrow">
        {#if props.icono}
          <button class="bigicon" onclick={chooseIcon} title="Cambiar icono" aria-label="Cambiar icono">{props.icono}</button>
        {:else}
          <button class="addicon" onclick={chooseIcon}><Icon name="smile" size={15} />Añadir icono</button>
        {/if}
      </div>

      {#if ws.has("asignaturas")}
        <div class="field">
          <span class="k">Asignatura</span>
          <Select
            value={subject?.id ?? NONE}
            label="Sin asignatura"
            options={[
              { value: NONE, label: "Sin asignatura" },
              ...ws.subjects.map((s) => ({ value: s.id, label: s.nombre })),
              ...(props.asignatura ? [{ value: AUTO, label: "Según la carpeta" }] : []),
            ]}
            onchange={setSubject}
          />
        </div>

        <div class="field">
          <span class="k">{term.uno}</span>
          <Select
            value={node?.parcial ?? NONE}
            disabled={!subject}
            label="Ninguno"
            options={[{ value: NONE, label: "Ninguno" }, ...(subject?.parciales ?? []).map((p) => ({ value: p.id, label: p.nombre }))]}
            onchange={setParcial}
          />
        </div>
      {/if}

      <div class="field">
        <span class="k">Fecha</span>
        <input type="date" aria-label="Fecha" value={props.fecha} onchange={(e) => ws.setProperty("fecha", e.currentTarget.value || null)} />
      </div>

      <div class="field">
        <span class="k">Letra de la nota</span>
        <Select
          value={props.fuente}
          label="La de la bóveda"
          options={[{ value: "", label: "La de la bóveda" }, { value: "display", label: "Inter Display" }, { value: "serif", label: "Serif" }]}
          onchange={(v) => ws.setProperty("fuente", v || null)}
        />
      </div>

      {#if ws.has("etiquetas")}
        <div class="field">
          <span class="k">Etiquetas</span>
          <div class="tags">
            {#each props.etiquetas as t (t)}
              <span class="tag">#{t}<button aria-label="Quitar etiqueta {t}" title="Quitar etiqueta" onclick={() => removeTag(t)}><Icon name="x" size={11} /></button></span>
            {/each}
            <input
              class="taginput"
              aria-label="Añadir etiqueta"
              placeholder="Añadir…"
              bind:value={tagInput}
              onkeydown={(e) => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); addTag(); } }}
            />
          </div>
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
  input { min-width: 0; background-color: transparent; border: 1px solid transparent; border-radius: 6px; color: var(--text); font-size: 13px; padding: 4px 8px; }
  input[type="date"] { width: 100%; box-sizing: border-box; }
  input:hover { background-color: var(--raised); }
  input:focus { outline: none; border-color: var(--accent); background-color: var(--raised); }
  .tags { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
  .tag { display: inline-flex; align-items: center; gap: 4px; background: var(--raised); border-radius: 10px; padding: 1px 4px 1px 9px; font-size: 12px; }
  .tag button { display: grid; place-items: center; background: none; border: 0; color: var(--muted); cursor: pointer; padding: 2px 3px; }
  .tag button:hover { color: var(--strong); }
  .taginput { flex: 1; min-width: 80px; }
</style>
