<script lang="ts">
  import { ws } from "./workspace.svelte";
  import Select from "./Select.svelte";
  import Icon from "./Icon.svelte";
  import { periodo } from "./menu";
  import { examinar, repasar } from "./features/estudio";
  import { ICONS, kindOf } from "./fileKinds";
  import { countdown, daysLeft } from "./exams";
  import { locale, t } from "./i18n.svelte";
  import type { Parcial, Subject } from "./api";

  // El componente se recrea por pestaña ({#key}); los campos se guardan al confirmarlos (change).
  let { id }: { id: string } = $props();

  const s = $derived(ws.subjectById(id));
  const term = $derived(periodo());
  const notes = $derived(ws.notesOf(id));
  const loose = $derived(ws.notesOf(id, null));
  const material = $derived(ws.filesOf(id));
  const recent = $derived([...notes].sort((a, b) => b.modified - a.modified).slice(0, 6));

  const fields = $derived([
    { key: "profesor", label: t("Profesor/a"), placeholder: t("Nombre") },
    { key: "creditos", label: t("Créditos"), placeholder: "6 ECTS" },
    { key: "cuatrimestre", label: t("Cuatrimestre"), placeholder: t("1.º cuatrimestre") },
  ] as const);

  const set = (patch: Partial<Omit<Subject, "id">>) => void ws.updateSubject(id, patch);
  const setParcial = (p: Parcial, patch: Partial<Omit<Parcial, "id">>) => void ws.updateParcial(id, p.id, patch);

  const next = $derived(
    (s?.parciales ?? [])
      .filter((p) => (daysLeft(p.fecha) ?? -1) >= 0)
      .sort((a, b) => a.fecha.localeCompare(b.fecha))[0]
  );
  const date = (iso: string) => new Date(iso + "T00:00:00").toLocaleDateString(locale(), { day: "numeric", month: "long" });
  const title = (name: string) => name.replace(/\.md$/, "");

  async function rename() {
    const name = await ws.ask(t("Renombrar «{nombre}»", { nombre: s!.nombre }), "", s!.nombre);
    if (name && (await ws.renameSubject(id, name))) {
      const tab = ws.tabByPath(`asignatura:${id}`);
      if (tab) tab.name = name;
    }
  }
  async function remove() {
    if (await ws.confirm(t("¿Quitar la asignatura «{nombre}»? Las notas y carpetas se conservan.", { nombre: s!.nombre }), t("Quitar asignatura"))) {
      await ws.deleteSubject(id);
    }
  }
  async function add() {
    const name = await ws.ask(t("Nombre del {periodo}", { periodo: term.uno.toLowerCase() }), t("Ej. {ejemplo}", { ejemplo: `${term.uno} ${s!.parciales.length + 1}` }));
    if (name) await ws.addParcial(id, name);
  }
  async function renameParcial(p: Parcial) {
    const name = await ws.ask(t("Renombrar «{nombre}»", { nombre: p.nombre }), "", p.nombre);
    if (name) setParcial(p, { nombre: name });
  }
  async function removeParcial(p: Parcial) {
    if (await ws.confirm(t("¿Quitar «{nombre}»? Las notas se conservan.", { nombre: p.nombre }), t("Quitar"))) await ws.deleteParcial(id, p.id);
  }
</script>

{#snippet list(items: typeof notes)}
  <ul>
    {#each items as n (n.path)}
      <li><button class="link" onclick={() => ws.open(n.path)}>{n.icon ? `${n.icon} ` : ""}{title(n.name)}</button></li>
    {:else}
      <li class="muted">{t("Sin notas")}</li>
    {/each}
  </ul>
{/snippet}

{#if s}
  <div class="home" style:--subj={s.color}>
    <header>
      <div class="head">
        <h1>{s.nombre}</h1>
        <p class="muted">
          {#if next}{t("Próximo examen:")} <b>{next.nombre}</b> · {date(next.fecha)} · <span class="cd">{countdown(next.fecha, t)}</span>
          {:else}{t("Sin exámenes programados")}{/if}
        </p>
      </div>
      <div class="actions">
        <button class="btn primary" onclick={() => ws.newSubjectNote(id)}><Icon name="note" size={15} />{t("Nota")}</button>
        {#if ws.has("repaso")}
          <button class="btn" onclick={() => repasar({ tipo: "asignatura", id }, s.nombre)}><Icon name="star" size={15} />{t("Repasar")}</button>
          <button class="btn" onclick={() => examinar({ tipo: "asignatura", id }, s.nombre)}><Icon name="tasks" size={15} />{t("Simular examen")}</button>
        {/if}
        <button class="btn" onclick={add}><Icon name="plus" size={15} />{term.uno}</button>
        <button class="icon-btn" title={t("Renombrar asignatura")} aria-label={t("Renombrar asignatura")} onclick={rename}><Icon name="edit" /></button>
        <button class="icon-btn" title={t("Quitar asignatura")} aria-label={t("Quitar asignatura")} onclick={remove}><Icon name="trash" /></button>
      </div>
    </header>

    <h2>{term.varios}</h2>
    {#if s.parciales.length === 0}
      <p class="muted">{t("Aún no hay {periodos}. Añade uno para poner fecha de examen y agrupar notas.", { periodos: term.varios.toLowerCase() })}</p>
    {/if}
    <div class="grid">
      {#each s.parciales as p (p.id)}
        {@const own = ws.notesOf(id, p.id)}
        <section class="card parcial" class:drop={ws.dropTarget === `${id}\n${p.id}`} data-dropassign="{id}&#10;{p.id}" data-dropdir={ws.abs(p.carpeta) ?? ws.abs(s.carpeta) ?? ws.vaultRoot}>
          <div class="ph">
            <h3>{p.nombre}</h3>
            <button class="icon-btn sm" title={t("Renombrar")} aria-label={t("Renombrar «{nombre}»", { nombre: p.nombre })} onclick={() => renameParcial(p)}><Icon name="edit" size={14} /></button>
            <button class="icon-btn sm" title={t("Quitar")} aria-label={t("Quitar «{nombre}»", { nombre: p.nombre })} onclick={() => removeParcial(p)}><Icon name="trash" size={14} /></button>
          </div>
          <div class="when">
            <input type="date" aria-label={t("Fecha del examen de {nombre}", { nombre: p.nombre })} value={p.fecha} onchange={(e) => setParcial(p, { fecha: e.currentTarget.value })} />
            <span class="cd">{countdown(p.fecha, t)}</span>
          </div>
          {@render list(own)}
          <div class="add">
            <button class="btn" onclick={() => ws.newSubjectNote(id, p.id)}><Icon name="note" size={15} />{t("Nueva nota")}</button>
            {#if ws.has("repaso")}<button class="btn" onclick={() => repasar({ tipo: "parcial", asignatura: id, id: p.id }, `${s.nombre} · ${p.nombre}`)}><Icon name="star" size={15} />{t("Repasar")}</button>{/if}
          </div>
        </section>
      {/each}
    </div>

    {#if loose.length}
      <h2>{t("Sin {periodo}", { periodo: term.uno.toLowerCase() })}</h2>
      <ul>
        {#each loose as n (n.path)}
          <li>
            <button class="link" onclick={() => ws.open(n.path)}>{title(n.name)}</button>
            {#if s.parciales.length}
              <span class="assign">
                <Select value="" label={t("Asignar a…")} options={s.parciales.map((p) => ({ value: p.id, label: p.nombre }))} onchange={(v) => ws.assignNote(n.path, id, v)} />
              </span>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}

    {#if material.length}
      <h2>{t("Material")}</h2>
      <ul>
        {#each material as n (n.path)}
          <li><button class="link file" onclick={() => ws.open(n.path)}><Icon name={ICONS[kindOf(n.name)]} size={14} />{n.name}</button></li>
        {/each}
      </ul>
    {/if}

    <h2>{t("Recientes")}</h2>
    <ul>
      {#each recent as n (n.path)}
        <li>
          <button class="link" onclick={() => ws.open(n.path)}>{title(n.name)}</button>
          <span class="muted">{new Date(n.modified * 1000).toLocaleDateString(locale())}</span>
        </li>
      {:else}
        <li class="muted">{t("Todavía no hay notas")}</li>
      {/each}
    </ul>

    <h2>{t("Ficha")}</h2>
    <section class="card info">
      {#each fields as f (f.key)}
        <label>{f.label}
          <input value={s[f.key]} placeholder={f.placeholder} onchange={(e) => set({ [f.key]: e.currentTarget.value })} />
        </label>
      {/each}
      <label>{t("Color")}
        <input type="color" value={s.color || "#0078d4"} onchange={(e) => set({ color: e.currentTarget.value })} />
      </label>
      <label class="wide">{t("Descripción y objetivos")}
        <textarea rows="3" value={s.descripcion} placeholder={t("Temario, criterios de evaluación, enlaces útiles…")} onchange={(e) => set({ descripcion: e.currentTarget.value })}></textarea>
      </label>
    </section>
  </div>
{:else}
  <p class="home muted">{t("Esta asignatura ya no existe.")}</p>
{/if}

<style>
  .home { height: 100%; overflow: auto; padding: 28px clamp(16px, 4vw, 36px) 48px; max-width: 1000px; margin: 0 auto; box-sizing: border-box; }
  header { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: flex-start; gap: 12px 16px; border-left: 4px solid var(--subj); padding-left: 16px; }
  .head { min-width: 0; }
  h1 { margin: 0; font-size: 28px; color: var(--strong); font-weight: 650; overflow-wrap: anywhere; }
  header p { margin: 6px 0 0; }
  h2 { font-size: 12px; letter-spacing: .06em; text-transform: uppercase; color: var(--muted); margin: 28px 0 10px; font-weight: 600; }
  h3 { flex: 1; min-width: 0; margin: 0; font-size: 15px; color: var(--strong); overflow-wrap: anywhere; }
  .muted { color: var(--muted); font-size: 13px; }
  .cd { color: var(--strong); font-size: 12px; }
  .actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
  .card { background: var(--side); border: 1px solid var(--border); border-radius: 10px; padding: 14px 16px; }
  .info { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; }
  label { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: var(--muted); }
  .wide { grid-column: 1 / -1; }
  input, textarea { min-width: 0; background: var(--pane); border: 1px solid var(--field-border); border-radius: 6px; color: var(--text); padding: 6px 8px; font-size: 13px; }
  input[type="color"] { padding: 2px; height: 32px; width: 60px; }
  textarea { resize: vertical; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(260px, 100%), 1fr)); gap: 12px; }
  .parcial { display: flex; flex-direction: column; gap: 10px; border-top: 3px solid var(--subj); }
  .parcial.drop { outline: 2px dashed var(--subj); outline-offset: -2px; }
  .ph { display: flex; align-items: center; gap: 2px; }
  .when { display: flex; align-items: center; gap: 10px; }
  .add { margin-top: auto; display: flex; flex-wrap: wrap; gap: 6px; }
  ul { list-style: none; margin: 0; padding: 0; }
  li { display: flex; gap: 12px; align-items: center; min-height: 26px; }
  .link { background: none; border: 0; padding: 2px 0; font-size: 13px; text-align: left; cursor: pointer; min-width: 0; overflow-wrap: anywhere; }
  .file { display: flex; align-items: center; gap: 6px; }
  .link:hover { color: var(--strong); text-decoration: underline; }
  .assign { width: 180px; }
</style>
