<!-- Imagen con zoom, arrastre y tamaño real. -->
<script lang="ts">
  import type { Snippet } from "svelte";
  import { convertFileSrc } from "@tauri-apps/api/core";
  import { t } from "../i18n.svelte";
  import Icon from "../Icon.svelte";
  import { viewerFocus } from "../actions";

  let { path, name, version, actions, fallback }: { path: string; name: string; version: number; actions: Snippet; fallback: Snippet } = $props();

  let natural = $state<[number, number] | null>(null);
  let failed = $state(false);
  let zoom = $state<number | "fit">("fit");
  let boxWidth = $state(0);
  let boxHeight = $state(0);
  let stage = $state<HTMLDivElement>();
  let from: { x: number; y: number } | null = null;

  const scale = $derived(
    zoom !== "fit" ? zoom : natural ? Math.min(1, (boxWidth - 32) / natural[0], (boxHeight - 32) / natural[1]) : 1,
  );
  const setZoom = (next: number) => (zoom = Math.min(16, Math.max(0.05, next)));

  function onload(e: Event) {
    const img = e.currentTarget as HTMLImageElement;
    // Un SVG sin tamaño propio da 0.
    natural = [img.naturalWidth || 600, img.naturalHeight || 600];
  }

  function onkeydown(e: KeyboardEvent) {
    if (e.altKey) return;
    if (e.key === "+" || e.key === "=") setZoom(scale * 1.25);
    else if (e.key === "-") setZoom(scale / 1.25);
    else if (e.key === "0") zoom = "fit";
    else if (e.key === "1") zoom = 1;
    else return;
    e.preventDefault();
  }

  function onwheel(e: WheelEvent) {
    if (!e.ctrlKey) return;
    e.preventDefault();
    setZoom(scale * (e.deltaY < 0 ? 1.1 : 1 / 1.1));
  }

  function onpointerdown(e: PointerEvent) {
    if (e.button !== 0) return;
    from = { x: e.clientX, y: e.clientY };
    stage!.setPointerCapture(e.pointerId);
  }

  function onpointermove(e: PointerEvent) {
    if (!from) return;
    stage!.scrollLeft -= e.clientX - from.x;
    stage!.scrollTop -= e.clientY - from.y;
    from = { x: e.clientX, y: e.clientY };
  }

  const release = () => (from = null);
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="viewer" {onkeydown}>
  <div class="vbar">
    {#if natural}<span>{natural[0]} × {natural[1]} px</span>{/if}
    <span class="grow"></span>
    <button class="icon-btn" title={t("Alejar")} aria-label={t("Alejar")} onclick={() => setZoom(scale / 1.25)}><Icon name="minus" size={16} /></button>
    <span class="percent">{Math.round(scale * 100)} %</span>
    <button class="icon-btn" title={t("Acercar")} aria-label={t("Acercar")} onclick={() => setZoom(scale * 1.25)}><Icon name="plus" size={16} /></button>
    <button class="icon-btn" class:on={zoom === "fit"} title={t("Ajustar a la vista")} aria-label={t("Ajustar a la vista")} aria-pressed={zoom === "fit"} onclick={() => (zoom = "fit")}><Icon name="fit" size={16} /></button>
    <button class="icon-btn text" class:on={zoom === 1} title={t("Tamaño real")} aria-label={t("Tamaño real")} aria-pressed={zoom === 1} onclick={() => (zoom = 1)}>1:1</button>
    {@render actions()}
  </div>

  <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
  <div
    class="stage"
    role="region"
    aria-label={t("Imagen")}
    tabindex="0"
    bind:this={stage}
    bind:clientWidth={boxWidth}
    bind:clientHeight={boxHeight}
    {onwheel}
    {onpointerdown}
    {onpointermove}
    onpointerup={release}
    onpointercancel={release}
    ondblclick={() => (zoom = zoom === 1 ? "fit" : 1)}
    use:viewerFocus
  >
    {#if failed}
      <div class="notice"><p>{t("No se pudo cargar la imagen")}</p>{@render fallback()}</div>
    {:else}
      <img src="{convertFileSrc(path)}?v={version}" alt={name} draggable="false" style:width={natural ? `${natural[0] * scale}px` : undefined} {onload} onerror={() => (failed = true)} />
    {/if}
  </div>
</div>

<style>
  .viewer { flex: 1; min-height: 0; display: flex; flex-direction: column; }
  .percent { min-width: 42px; text-align: center; }
  .stage { display: flex; cursor: grab; touch-action: none; }
  .stage:active { cursor: grabbing; }
  /* Cuadrícula para ver las transparencias. */
  img { margin: auto; flex-shrink: 0; user-select: none; box-shadow: 0 2px 12px var(--shadow); background: repeating-conic-gradient(#ccc 0 25%, #fff 0 50%) 0 0 / 16px 16px; }
</style>
