<script lang="ts">
  import { ws, findNode } from "./workspace.svelte";
  import { readProps } from "./frontmatter";
  import Select from "./Select.svelte";

  let tagInput = $state("");

  const tab = $derived(ws.active?.kind === "note" ? ws.active : null);
  const rel = $derived(tab && ws.vaultRoot ? tab.path.slice(ws.vaultRoot.length + 1).split("/") : []);
  const subject = $derived(rel.length >= 2 ? rel[0] : "");
  const parcial = $derived(rel.length >= 3 ? rel[1] : "");
  const subjects = $derived(ws.tree.filter((n) => n.is_dir));
  const parciales = $derived(
    subject ? (findNode(ws.tree, `${ws.vaultRoot}/${subject}`)?.children ?? []).filter((c) => c.is_dir) : []
  );
  const props = $derived(tab ? readProps(tab.content) : { fecha: "", etiquetas: [] as string[], icono: "" });

  function setSubject(name: string) {
    if (!tab || !ws.vaultRoot) return;
    ws.moveEntry(tab.path, name ? `${ws.vaultRoot}/${name}` : ws.vaultRoot);
  }
  function setParcial(name: string) {
    if (!tab || !subject) return;
    ws.moveEntry(tab.path, name ? `${ws.vaultRoot}/${subject}/${name}` : `${ws.vaultRoot}/${subject}`);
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
    <header>PROPIEDADES</header>
    <div class="body">
      <div class="iconrow">
        {#if props.icono}
          <button class="bigicon" onclick={chooseIcon} title="Cambiar icono" aria-label="Cambiar icono">{props.icono}</button>
        {:else}
          <button class="addicon" onclick={chooseIcon}>☺ Añadir icono</button>
        {/if}
      </div>

      <div class="field">
        <span class="k">Asignatura</span>
        <Select
          value={subject}
          label="— Sin asignatura"
          options={[{ value: "", label: "— Sin asignatura" }, ...subjects.map((s) => ({ value: s.name, label: s.name }))]}
          onchange={setSubject}
        />
      </div>

      <div class="field">
        <span class="k">Parcial</span>
        <Select
          value={parcial}
          disabled={!subject}
          label="— Sin parcial (nota suelta)"
          options={[{ value: "", label: "— Sin parcial (nota suelta)" }, ...parciales.map((p) => ({ value: p.name, label: p.name }))]}
          onchange={setParcial}
        />
      </div>

      <div class="field">
        <span class="k">Fecha</span>
        <input type="date" aria-label="Fecha" value={props.fecha} onchange={(e) => ws.setProperty("fecha", e.currentTarget.value || null)} />
      </div>

      <div class="field">
        <span class="k">Etiquetas</span>
        <div class="tags">
          {#each props.etiquetas as t (t)}
            <span class="tag">#{t}<button aria-label="Quitar etiqueta {t}" onclick={() => removeTag(t)}>×</button></span>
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
    </div>
  </div>
{/if}

<style>
  .props { display: flex; flex-direction: column; height: 100%; min-height: 0; min-width: 0; }
  header { padding: 10px 14px 6px; font-size: 11px; letter-spacing: .06em; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; flex-shrink: 0; }
  .body { flex: 1; min-height: 0; overflow-y: auto; overflow-x: hidden; padding: 4px 14px 16px; display: flex; flex-direction: column; gap: 14px; }

  .iconrow { min-height: 28px; }
  .bigicon { font-size: 52px; line-height: 1; background: none; border: 0; cursor: pointer; padding: 4px 6px; border-radius: 12px; }
  .bigicon:hover { background: #26292d; }
  .addicon { background: none; border: 0; color: var(--muted); font-size: 12px; cursor: pointer; padding: 4px 6px; border-radius: 6px; opacity: .7; }
  .addicon:hover { opacity: 1; background: #26292d; color: #fff; }

  .field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
  .k { font-size: 12px; color: var(--muted); }
  input[type="date"], .taginput { min-width: 0; background-color: transparent; border: 1px solid transparent; border-radius: 6px; color: var(--text); font: inherit; font-size: 13px; padding: 4px 6px; }
  input[type="date"] { width: 100%; box-sizing: border-box; }
  input[type="date"]:hover, .taginput:hover { background-color: #26292d; }
  input:focus { outline: none; border-color: var(--accent); background-color: #26292d; }
  .tags { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
  .tag { display: inline-flex; align-items: center; gap: 4px; background: #26292d; border-radius: 10px; padding: 1px 4px 1px 9px; font-size: 12px; }
  .tag button { background: none; border: 0; color: var(--muted); cursor: pointer; padding: 0 4px; }
  .tag button:hover { color: #fff; }
  .taginput { flex: 1; min-width: 80px; }
</style>