<script lang="ts">
  import { ws } from "./workspace.svelte";
  import { countdown, upcomingExams } from "./exams";
  import { t } from "./i18n.svelte";

  /** `empty`: montado en la pantalla sin pestañas, no en la barra de estado. */
  let { empty = false }: { empty?: boolean } = $props();

  // Se recalcula cada minuto (cambio de día) y al volver a la ventana.
  let now = $state(new Date());
  $effect(() => {
    const tick = () => (now = new Date());
    const id = setInterval(tick, 60_000);
    window.addEventListener("focus", tick);
    return () => {
      clearInterval(id);
      window.removeEventListener("focus", tick);
    };
  });

  const next = $derived(upcomingExams(ws.subjects, now).slice(0, empty ? 3 : 1));
</script>

{#if next.length}
  <div class:empty>
    {#each next as { subject, parcial } (subject.id + parcial.id)}
      <button title={t("Abrir inicio de la asignatura")} onclick={() => ws.openHome(subject.id)}>
        {subject.nombre} · {parcial.nombre} · {countdown(parcial.fecha, t, now)}
      </button>
    {/each}
  </div>
{/if}

<style>
  div { display: flex; min-width: 0; }
  div.empty { flex-direction: column; align-items: center; gap: 4px; }
  button { background: none; border: 0; color: inherit; font: inherit; font-size: 12px; cursor: pointer; padding: 0 8px; min-height: 24px; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
</style>
