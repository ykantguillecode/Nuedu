<!-- Documento LaTeX: el PDF compilado o la fuente en solo lectura. -->
<script lang="ts">
  import { untrack, type Snippet } from "svelte";
  import { api } from "../api";
  import { tex, type FalloTex, type MotorTex } from "../api/tex";
  import { t, tError } from "../i18n.svelte";
  import Icon from "../Icon.svelte";
  import { ws } from "../workspace.svelte";
  import PdfViewer from "./PdfViewer.svelte";

  let { path, name, actions, fallback }: { path: string; name: string; actions: Snippet; fallback: Snippet } = $props();

  let motor = $state<MotorTex>();
  let pdf = $state("");
  /** Cambia en cada compilación: el PDF tiene la misma ruta y hay que recargarlo. */
  let version = $state(0);
  let ocupado = $state<"compilando" | "descargando" | null>(null);
  let bajados = $state(0);
  let fallo = $state.raw<FalloTex | null>(null);
  let verFuente = $state(false);
  let fuente = $state("");

  async function compilar(forzar: boolean) {
    ocupado = "compilando";
    fallo = null;
    try {
      pdf = await tex.compilar(path, forzar);
      version++;
    } catch (e) {
      pdf = "";
      fallo = e && typeof e === "object" && "mensaje" in e ? (e as FalloTex) : { linea: null, mensaje: String(e), registro: "" };
    }
    ocupado = null;
  }

  async function comprobar() {
    try {
      motor = await tex.estado();
    } catch (e) {
      fallo = { linea: null, mensaje: String(e), registro: "" };
      return;
    }
    // Sin motor puede quedar un PDF al día; si no, se enseña la fuente.
    await compilar(false);
    if (!motor && !pdf) fallo = null;
  }

  async function descargar() {
    ocupado = "descargando";
    fallo = null;
    bajados = 0;
    try {
      await tex.descargar((b) => (bajados = b));
      ocupado = null;
      await comprobar();
    } catch (e) {
      ocupado = null;
      fallo = { linea: null, mensaje: String(e), registro: "" };
    }
  }

  $effect(() => {
    api.read(path).then((s) => (fuente = s), (e) => (fuente = tError(e)));
    untrack(() => void comprobar());
  });
  // Al cerrar Ajustes puede que ya haya motor.
  $effect(() => {
    if (ws.settings === null && untrack(() => motor === null && !pdf && !ocupado)) void comprobar();
  });
</script>

{#snippet botones()}
  {#if pdf || motor}
    <button class="btn" aria-pressed={verFuente} onclick={() => (verFuente = !verFuente)}>{verFuente ? t("Ver PDF") : t("Ver fuente")}</button>
  {/if}
  {#if motor}
    <button class="btn" disabled={!!ocupado} onclick={() => { verFuente = false; void compilar(true); }}>{t("Recompilar")}</button>
  {/if}
  {@render actions()}
{/snippet}

{#if pdf && !verFuente && !ocupado}
  {#key version}
    <PdfViewer path={pdf} actions={botones} {fallback} />
  {/key}
{:else}
  <div class="vbar"><span class="grow">{name}</span>{@render botones()}</div>
  <div class="stage">
    {#if ocupado}
      <div class="notice" role="status">
        <p>{ocupado === "compilando" ? t("Compilando…") : t("Descargando… {mb} MB", { mb: (bajados / 1e6).toFixed(1) })}</p>
        {#if ocupado === "compilando" && motor === "tectonic"}<p>{t("La primera vez se descargan los paquetes y puede tardar varios minutos.")}</p>{/if}
        <button class="btn" onclick={() => tex.cancelar()}>{t("Cancelar")}</button>
      </div>
    {:else}
      {#if motor === null}
        <div class="notice">
          <p>{t("Para ver el PDF hace falta un motor de LaTeX.")}</p>
          <button class="btn primary" onclick={descargar}><Icon name="download" size={16} />{t("Descargar Tectonic")}</button>
        </div>
      {/if}
      {#if fallo && !verFuente}
        <div class="notice" role="alert">
          <p>{fallo.linea ? `${t("Línea {linea}", { linea: fallo.linea })}: ` : ""}{tError(fallo.mensaje)}</p>
          {#if fallo.registro}<details><summary>{t("Registro completo")}</summary><pre>{fallo.registro}</pre></details>{/if}
        </div>
      {/if}
      {#if verFuente || motor === null}<pre>{fuente}</pre>{/if}
    {/if}
  </div>
{/if}

<style>
  pre { margin: 0; padding: 12px 16px; font-size: 12px; white-space: pre-wrap; overflow-wrap: anywhere; text-align: left; user-select: text; -webkit-user-select: text; }
</style>
