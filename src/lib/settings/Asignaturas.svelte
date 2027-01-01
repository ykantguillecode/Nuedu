<!-- Lista de asignaturas: color, nombre, quitar y añadir. Se guarda al momento. -->
<script lang="ts">
  import { t } from "../i18n.svelte";
  import Icon from "../Icon.svelte";
  import { ws } from "../workspace.svelte";

  let newName = $state("");

  async function add() {
    const name = newName.trim();
    if (name && (await ws.createSubject(name))) newName = "";
  }
  async function remove(id: string, nombre: string) {
    if (await ws.confirm(t("¿Quitar la asignatura «{nombre}»? Las notas y carpetas se conservan.", { nombre }), t("Quitar asignatura"))) {
      await ws.deleteSubject(id);
    }
  }
</script>

<ul class="subjects">
  {#each ws.subjects as s (s.id)}
    <li>
      <input type="color" aria-label={t("Color de {nombre}", { nombre: s.nombre })} value={s.color || "#0078d4"} onchange={(e) => ws.updateSubject(s.id, { color: e.currentTarget.value })} />
      <input class="text" aria-label={t("Nombre de la asignatura")} value={s.nombre} onchange={async (e) => { const input = e.currentTarget; if (!(await ws.renameSubject(s.id, input.value))) input.value = ws.subjectById(s.id)?.nombre ?? input.value; }} />
      <button class="icon-btn" title={t("Quitar asignatura")} aria-label={t("Quitar «{nombre}»", { nombre: s.nombre })} onclick={() => remove(s.id, s.nombre)}><Icon name="trash" size={16} /></button>
    </li>
  {/each}
</ul>
<form onsubmit={(e) => { e.preventDefault(); void add(); }}>
  <input class="text" bind:value={newName} placeholder={t("Nueva asignatura")} aria-label={t("Nueva asignatura")} />
  <button class="btn" type="submit"><Icon name="plus" size={14} />{t("Añadir")}</button>
</form>

<style>
  ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
  li, form { display: flex; align-items: center; gap: 8px; }
  form { margin-top: 10px; }
  .text { flex: 1; min-width: 0; background: var(--pane); border: 1px solid var(--field-border); border-radius: 7px; padding: 6px 10px; font-size: 13px; }
  input[type="color"] { width: 34px; height: 32px; padding: 2px; border: 1px solid var(--field-border); border-radius: 7px; background: var(--pane); cursor: pointer; }
</style>
