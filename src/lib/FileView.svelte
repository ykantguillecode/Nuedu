<!-- Pestaña de un archivo que no es nota: visor según el tipo. -->
<script lang="ts">
  import { untrack } from "svelte";
  import { api } from "./api";
  import { archivos } from "./api/archivos";
  import { ICONS, isExecutable, kindOf } from "./fileKinds";
  import { t } from "./i18n.svelte";
  import Icon from "./Icon.svelte";
  import CanvasEditor from "./canvas/CanvasEditor.svelte";
  import ImageViewer from "./viewers/ImageViewer.svelte";
  import MediaViewer from "./viewers/MediaViewer.svelte";
  import PdfViewer from "./viewers/PdfViewer.svelte";
  import TexViewer from "./viewers/TexViewer.svelte";
  import { ws, type Tab } from "./workspace.svelte";

  let { tab }: { tab: Tab } = $props();
  const kind = $derived(kindOf(tab.path));
  const exe = $derived(isExecutable(tab.path));
  // Si el archivo cambia en disco, el visor se vuelve a cargar.
  const modified = $derived(ws.nodesByPath.get(tab.path)?.modified ?? 0);
  // Un SVG puede ser un lienzo de Nuedu: hay que leerlo para saberlo.
  const svg = $derived(/\.svg$/i.test(tab.path));
  let leido = $state<{ path: string; lienzo: boolean }>();
  $effect(() => {
    const path = tab.path;
    void modified;
    // Un lienzo abierto no se vuelve a comprobar: sus propios guardados cambian `modified`.
    if (!svg || untrack(() => leido?.path === path && leido.lienzo)) return;
    const anotar = (lienzo: boolean) => { if (path === tab.path) leido = { path, lienzo }; };
    api.read(path).then((s) => anotar(s.includes("data-nuedu-lienzo")), () => anotar(false));
  });
  const openExternal = () => ws.run(() => archivos.fileOpenExternal(tab.path));
  const reveal = () => ws.run(() => archivos.fileReveal(tab.path));
</script>

{#snippet fallback()}
  {#if !exe}<button class="btn primary" onclick={openExternal}><Icon name="open" size={16} />{t("Abrir con la aplicación del sistema")}</button>{/if}
{/snippet}

{#snippet actions()}
  {#if !exe}
    <button class="icon-btn" title={t("Abrir con la aplicación del sistema")} aria-label={t("Abrir con la aplicación del sistema")} onclick={openExternal}><Icon name="open" size={16} /></button>
  {/if}
  <button class="icon-btn" title={t("Mostrar en la carpeta")} aria-label={t("Mostrar en la carpeta")} onclick={reveal}><Icon name="files" size={16} /></button>
{/snippet}

<div class="file-view">
  {#if svg && leido?.path !== tab.path}
    <!-- leyendo el SVG -->
  {:else if svg && leido?.lienzo}
    <!-- Sin `modified` en la clave: cada guardado propio remontaría el editor. -->
    {#key tab.path}
      <CanvasEditor path={tab.path} name={tab.name} version={modified} {actions} {fallback} />
    {/key}
  {:else}
    {#key `${tab.path}\n${modified}`}
      {#if kind === "pdf"}
        <PdfViewer path={tab.path} {actions} {fallback} />
      {:else if kind === "tex"}
        <TexViewer path={tab.path} name={tab.name} {actions} {fallback} />
      {:else if kind === "image"}
        <ImageViewer path={tab.path} name={tab.name} version={modified} {actions} {fallback} />
      {:else if kind === "video" || kind === "audio"}
        <MediaViewer path={tab.path} name={tab.name} video={kind === "video"} {actions} {fallback} />
      {:else}
        <div class="card">
          <Icon name={ICONS[kind]} size={44} />
          <h2>{tab.name}</h2>
          <p>{exe ? t("Es un programa: Nuedu no lo abre.") : t("Nuedu no puede mostrar este tipo de archivo.")}</p>
          <div>
            {#if !exe}<button class="btn primary" onclick={openExternal}><Icon name="open" size={16} />{t("Abrir con la aplicación del sistema")}</button>{/if}
            <button class="btn" onclick={reveal}><Icon name="files" size={16} />{t("Mostrar en la carpeta")}</button>
          </div>
        </div>
      {/if}
    {/key}
  {/if}
</div>

<style>
  .file-view { height: 100%; min-width: 0; display: flex; flex-direction: column; }
  .card { margin: auto; padding: 24px; text-align: center; color: var(--muted); max-width: 100%; }
  .card h2 { color: var(--strong); font-size: 17px; margin: 10px 0 0; overflow-wrap: anywhere; }
  .card p { font-size: 13px; }
  .card div { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; }

  /* Barra y escenario comunes a los visores */
  .file-view :global(.vbar) { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; padding: 4px 8px; border-bottom: 1px solid var(--border); font-size: 12px; color: var(--muted); flex-shrink: 0; }
  .file-view :global(.vbar .grow) { flex: 1; }
  .file-view :global(.vbar .text) { width: auto; min-width: 46px; padding: 0 6px; font-size: 12px; }
  .file-view :global(.vbar input) { border: 1px solid var(--field-border); border-radius: 6px; padding: 3px 7px; font-size: 12px; }
  .file-view :global(.vbar input:focus) { outline: none; border-color: var(--accent); }
  .file-view :global(.stage) { flex: 1; min-height: 0; overflow: auto; background: var(--outer); }
  /* El visor toma el foco al abrirse: el marco solo si se está usando el teclado. */
  .file-view :global(.stage:focus) { outline: none; }
  :global(html[data-kbd]) .file-view :global(.stage:focus) { outline: 2px solid var(--accent); outline-offset: -2px; }
  .file-view :global(.notice) { margin: auto; padding: 24px; text-align: center; color: var(--muted); font-size: 13px; }
</style>
