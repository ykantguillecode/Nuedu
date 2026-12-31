<!-- Vista virtual asignatura / parcial / nota: no depende de las carpetas. -->
<script lang="ts">
  import { ws } from "./workspace.svelte";
  import { contextmenu, nodeMenu, periodo, popup, studyItems, type MenuItem } from "./menu";
  import { dragsource } from "./dnd";
  import type { Node, Subject } from "./api";
  import Icon from "./Icon.svelte";
  import { t } from "./i18n.svelte";

  const HOME = "asignatura:";
  const isOpen = (key: string) => ws.expanded[key] ?? true;
  const toggle = (key: string) => (ws.expanded[key] = !isOpen(key));
  const loose = $derived(ws.notes.filter((n) => !n.subject));

  function subjectMenu(s: Subject): MenuItem[] {
    return [
      { label: t("Abrir inicio de la asignatura"), action: () => ws.openHome(s.id) },
      { label: t("Nueva nota"), action: () => ws.newSubjectNote(s.id) },
      { label: t("Nuevo {periodo}…", { periodo: periodo().uno.toLowerCase() }), action: async () => {
        const name = await ws.ask(t("Nombre del {periodo}", { periodo: periodo().uno.toLowerCase() }), t("Ej. {ejemplo}", { ejemplo: `${periodo().uno} 1` }));
        if (name) await ws.addParcial(s.id, name);
      } },
      ...studyItems({ tipo: "asignatura", id: s.id }, s.nombre),
    ];
  }
</script>

{#snippet note(n: Node, depth: number)}
  <div class="row" class:active={n.path === ws.activePath} style:padding-left="{depth * 14 + 26}px">
    <button class="name" use:contextmenu={() => nodeMenu(n, 1)} use:dragsource={() => ({ path: n.path, label: n.name.replace(/\.md$/, "") })} onclick={() => ws.open(n.path)}>
      {#if n.icon}<span class="emoji">{n.icon}</span>{/if}{n.name.replace(/\.md$/, "")}
    </button>
    {#if ws.has("favoritos")}
      {@const fav = ws.favorites.includes(n.path)}
      <button class="icon-btn sm act" class:fav title={fav ? t("Quitar de favoritos") : t("Añadir a favoritos")} aria-label={fav ? t("Quitar de favoritos") : t("Añadir a favoritos")} onclick={() => ws.toggleFavorite(n.path)}><Icon name="star" size={13} fill={fav} /></button>
    {/if}
  </div>
{/snippet}

<div data-dropassign="">
{#each ws.subjects as s (s.id)}
  {@const key = HOME + s.id}
  {@const drop = `${s.id}\n`}
  <div data-dropassign={drop} data-dropdir={ws.abs(s.carpeta) ?? ws.vaultRoot}>
    <div class="row subject" class:active={key === ws.activePath} class:drop={ws.dropTarget === drop} style:--subj={s.color}>
      <button class="chev" aria-label={isOpen(key) ? t("Contraer") : t("Expandir")} aria-expanded={isOpen(key)} onclick={() => toggle(key)}><Icon name={isOpen(key) ? "down" : "right"} size={14} /></button>
      <button class="name" use:contextmenu={() => subjectMenu(s)} onclick={() => ws.openHome(s.id)}><span class="swatch"></span>{s.nombre}</button>
      <button class="icon-btn sm act" title={t("Nueva nota en {nombre}", { nombre: s.nombre })} aria-label={t("Nueva nota en {nombre}", { nombre: s.nombre })} onclick={() => ws.newSubjectNote(s.id)}><Icon name="note" size={14} /></button>
      <button class="icon-btn sm act" title={t("Más acciones")} aria-label={t("Más acciones de {nombre}", { nombre: s.nombre })} onclick={(e) => popup(e, subjectMenu(s))}><Icon name="more" size={14} /></button>
    </div>
    {#if isOpen(key)}
      {#each s.parciales as p (p.id)}
        {@const pkey = `${key}\n${p.id}`}
        {@const pdrop = `${s.id}\n${p.id}`}
        {@const notes = ws.notesOf(s.id, p.id)}
        <div data-dropassign={pdrop} data-dropdir={ws.abs(p.carpeta) ?? ws.abs(s.carpeta) ?? ws.vaultRoot}>
          <div class="row group" class:drop={ws.dropTarget === pdrop}>
            <button class="name" use:contextmenu={() => studyItems({ tipo: "parcial", asignatura: s.id, id: p.id }, `${s.nombre} · ${p.nombre}`)} aria-expanded={isOpen(pkey)} onclick={() => toggle(pkey)}><Icon name={isOpen(pkey) ? "down" : "right"} size={13} />{p.nombre}<span class="count">{notes.length}</span></button>
            <button class="icon-btn sm act" title={t("Nueva nota en {nombre}", { nombre: p.nombre })} aria-label={t("Nueva nota en {nombre}", { nombre: p.nombre })} onclick={() => ws.newSubjectNote(s.id, p.id)}><Icon name="note" size={14} /></button>
          </div>
          {#if isOpen(pkey)}
            {#each notes as n (n.path)}{@render note(n, 1)}{/each}
          {/if}
        </div>
      {/each}
      <!-- Sin parcial: soltar aquí quita el parcial -->
      <div data-dropassign={`${s.id}\n-`} class:drop={ws.dropTarget === `${s.id}\n-`}>
        {#each ws.notesOf(s.id, null) as n (n.path)}{@render note(n, 0)}{/each}
      </div>
    {/if}
  </div>
{:else}
  <p class="hint">{t("Aún no hay asignaturas. Créalas con «Nuevo».")}</p>
{/each}

{#if loose.length}
  <div data-dropassign={"\n"}>
    <div class="row group heading" class:drop={ws.dropTarget === "\n"}>
      <button class="name" aria-expanded={isOpen(HOME)} onclick={() => toggle(HOME)}><Icon name={isOpen(HOME) ? "down" : "right"} size={13} />{t("Sin asignatura")}<span class="count">{loose.length}</span></button>
    </div>
    {#if isOpen(HOME)}
      {#each loose as n (n.path)}{@render note(n, 0)}{/each}
    {/if}
  </div>
{/if}
</div>

<style>
  .row { display: flex; align-items: center; gap: 2px; min-height: 28px; padding: 0 6px; }
  .row:hover { background: var(--hover); }
  .row.active { background: var(--active); }
  .drop { background: rgba(0, 120, 212, .3); outline: 1px solid var(--accent); outline-offset: -1px; }
  .subject { margin-top: 4px; }
  .chev { width: 18px; height: 22px; display: grid; place-items: center; flex-shrink: 0; padding: 0; background: none; border: 0; color: var(--muted); cursor: pointer; }
  .name { flex: 1; min-width: 0; display: block; text-align: left; background: none; border: 0; padding: 3px 0; cursor: pointer; font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .subject .name { font-weight: 600; color: var(--strong); }
  .swatch { display: inline-block; width: 9px; height: 9px; border-radius: 3px; background: var(--subj); margin: 0 7px 0 2px; }
  .group { padding-left: 24px; color: var(--muted); }
  .group .name { display: flex; align-items: center; gap: 5px; font-size: 12px; font-weight: 500; }
  .heading { padding-left: 8px; margin-top: 10px; }
  .count { font-weight: 400; margin-left: 2px; }
  .emoji { margin-right: 6px; }
  .act { opacity: 0; }
  .act.fav { opacity: 1; color: var(--star); }
  .row:hover .act, .row:focus-within .act { opacity: 1; }
  .hint { padding: 8px 14px; color: var(--muted); font-size: 12px; line-height: 1.5; }
</style>
