<!-- Motor de LaTeX: estado y descarga de Tectonic. -->
<script lang="ts">
  import { tex, type MotorTex } from "../api/tex";
  import { t, tError } from "../i18n.svelte";

  let motor = $state<MotorTex>();
  let bajados = $state<number | null>(null);
  let error = $state("");

  const leer = () => tex.estado().then((m) => (motor = m), (e) => (error = tError(e)));
  void leer();

  async function descargar() {
    error = "";
    bajados = 0;
    try {
      await tex.descargar((b) => (bajados = b));
      await leer();
    } catch (e) {
      error = tError(e);
    }
    bajados = null;
  }
</script>

<div class="fila">
  <div>
    <b>LaTeX</b>
    <small role="status">
      {#if error}{error}
      {:else if bajados !== null}{t("Descargando… {mb} MB", { mb: (bajados / 1e6).toFixed(1) })}
      {:else if motor}{t("Motor: {motor}", { motor })}
      {:else if motor === null}{t("Sin motor de LaTeX. Tectonic ocupa unos 25 MB.")}{/if}
    </small>
    <small>{t("En Linux la compilación va aislada y solo ve la carpeta del documento. En otros sistemas, compila solo documentos de confianza.")}</small>
  </div>
  {#if bajados !== null}
    <button class="btn" onclick={() => tex.cancelar()}>{t("Cancelar")}</button>
  {:else if motor === null}
    <button class="btn" onclick={descargar}>{t("Descargar Tectonic")}</button>
  {/if}
</div>
