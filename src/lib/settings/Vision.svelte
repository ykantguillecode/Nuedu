<!-- Herramientas locales: reconocimiento de lienzos. -->
<script lang="ts">
  import { ajustesVision, guardarVision, reconocer } from "../api/reconocer";
  import { t, tError } from "../i18n.svelte";

  const inicial = ajustesVision();
  let base = $state(inicial.base);
  let modelo = $state(inicial.modelo);
  let modelos = $state<string[]>([]);
  let mensaje = $state("");

  const guardar = () => guardarVision(base, modelo);

  async function comprobar() {
    mensaje = "";
    try {
      modelos = await reconocer.modelos(base);
      mensaje = modelos.length ? t("Modelos disponibles: {lista}", { lista: modelos.join(", ") }) : t("El servidor no tiene modelos");
    } catch (e) {
      mensaje = tError(e);
    }
  }
</script>

<h4>{t("Texto y fórmulas de los lienzos")}</h4>
<p>{t("Un modelo de visión en este equipo (Ollama u otro compatible con OpenAI) lee tu letra. Nuedu no lo instala ni lo descarga. Sin modelo se usa el OCR, que lee mal la letra a mano.")}</p>
<label>{t("Dirección del servidor")}<input bind:value={base} onchange={guardar} autocomplete="off" spellcheck="false" /></label>
<label>{t("Modelo")}<input bind:value={modelo} onchange={guardar} list="modelos-vision" placeholder="qwen3-vl:4b-instruct" autocomplete="off" spellcheck="false" /></label>
<datalist id="modelos-vision">{#each modelos as m (m)}<option value={m}></option>{/each}</datalist>
<button class="btn" onclick={comprobar}>{t("Comprobar")}</button>
<p role="status">{mensaje}</p>

<style>
  h4 { margin: 12px 0 6px; font-size: 14px; color: var(--strong); }
  label { display: block; margin-bottom: 8px; font-size: 13px; }
  input { display: block; width: 100%; box-sizing: border-box; margin-top: 4px; background: var(--pane); border: 1px solid var(--field-border); border-radius: 7px; color: var(--strong); padding: 6px 10px; font: inherit; }
</style>
