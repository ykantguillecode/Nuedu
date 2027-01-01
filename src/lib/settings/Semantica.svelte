<!-- Herramientas locales: búsqueda semántica. -->
<script lang="ts">
  import { onMount } from "svelte";
  import { semantica, type Estado } from "../api/semantica";
  import { t, tError } from "../i18n.svelte";

  let estado = $state<Estado | null>(null);
  let bytes = $state(0);
  let error = $state("");

  const mb = $derived(Math.round((estado?.bytes ?? 0) / 1e6));

  const cargar = () => semantica.estado().then((e) => (estado = e), (e) => (error = tError(e)));

  async function hacer(fn: () => Promise<void>) {
    error = "";
    try {
      await fn();
    } catch (e) {
      error = tError(e);
    }
    await cargar();
  }

  function descargar() {
    bytes = 0;
    if (estado) estado.descargando = true;
    void hacer(semantica.descargar);
  }

  onMount(() => {
    void cargar();
    const dejar = semantica.alProgresar((n) => {
      bytes = n;
      // Si se reabrió Ajustes a media descarga, nadie más avisa del final.
      if (estado && n >= estado.bytes) setTimeout(cargar, 500);
    });
    return () => void dejar.then((f) => f());
  });
</script>

<h4>{t("Búsqueda por significado y etiquetas sugeridas")}</h4>
<p>{t("Un modelo en este equipo encuentra notas que tratan de lo que buscas aunque no usen esas palabras. Tus notas no salen de aquí. Ocupa {mb} MB y usa unos 600 MB de memoria al cargarse.", { mb })}</p>
{#if estado?.descargando}
  <progress max={estado.bytes} value={bytes} aria-label={t("Descargando el modelo")}></progress>
  <button class="btn" onclick={() => hacer(semantica.cancelar)}>{t("Cancelar")}</button>
{:else if estado?.instalado}
  <p>{t("Modelo instalado.")}</p>
  <button class="btn" onclick={() => hacer(semantica.borrar)}>{t("Borrar modelo")}</button>
{:else if estado}
  <button class="btn" onclick={descargar}>{t("Descargar modelo")}</button>
{/if}
{#if error}<p class="error" role="alert">{error}</p>{/if}

<style>
  h4 { margin: 12px 0 6px; font-size: 14px; color: var(--strong); }
  progress { display: block; width: 100%; margin-bottom: 8px; accent-color: var(--accent); }
</style>
