<!-- Audio y vídeo con los controles nativos, velocidad y marcas de tiempo para las notas. -->
<script lang="ts">
  import { untrack, type Snippet } from "svelte";
  import { convertFileSrc } from "@tauri-apps/api/core";
  import { archivos } from "../api/archivos";
  import { insertarMarca, salto } from "../features/archivos";
  import { clock } from "../fileKinds";
  import { t, tError } from "../i18n.svelte";
  import { ws } from "../workspace.svelte";
  import Icon from "../Icon.svelte";
  import { viewerFocus } from "../actions";

  let { path, name, video, actions, fallback }: { path: string; name: string; video: boolean; actions: Snippet; fallback: Snippet } = $props();

  const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];
  let src = $state("");
  let error = $state("");
  let speed = $state(1);
  let time = $state(0);
  let duration = $state(0);
  let player = $state<HTMLMediaElement>();
  const start = untrack(() => salto(path));

  $effect(() => {
    // En Linux, un servidor local; en el resto, el protocolo `asset`.
    archivos.mediaUrl(path).then((url) => (src = url ?? convertFileSrc(path)), (e) => (error = tError(e)));
  });
  $effect(() => {
    if (player) player.playbackRate = speed;
  });

  function onloadedmetadata() {
    player!.playbackRate = speed;
    if (start !== undefined) player!.currentTime = start;
  }

  const mark = () => player && insertarMarca(path, player.currentTime);
  // Sin una nota abierta no hay dónde escribir la marca.
  const noNote = $derived(ws.lastNoteId === null || !ws.byId(ws.lastNoteId));
  const fail = () => (error = t("Este archivo no se puede reproducir aquí."));

  function onkeydown(e: KeyboardEvent) {
    // Botones y controles nativos ya responden solos.
    if (!player || e.ctrlKey || e.metaKey || e.altKey || !(e.target as HTMLElement).classList.contains("stage")) return;
    const k = e.key.toLowerCase();
    if (k === " " || k === "k") {
      if (player.paused) void player.play();
      else player.pause();
    } else if (k === "arrowleft") player.currentTime -= 5;
    else if (k === "arrowright") player.currentTime += 5;
    else if (k === "j") player.currentTime -= 10;
    else if (k === "l") player.currentTime += 10;
    else if (k === "<" || k === ">") speed = SPEEDS[Math.min(SPEEDS.length - 1, Math.max(0, SPEEDS.indexOf(speed) + (k === ">" ? 1 : -1)))];
    else if (k === "t") mark();
    else return;
    e.preventDefault();
  }

</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="viewer" {onkeydown}>
  <div class="vbar">
    <div class="speeds" role="group" aria-label={t("Velocidad")}>
      {#each SPEEDS as s (s)}
        <button class="icon-btn text" class:on={speed === s} aria-pressed={speed === s} onclick={() => (speed = s)}>{s}×</button>
      {/each}
    </div>
    <span class="grow"></span>
    <button class="btn" title={noNote ? t("Abre una nota antes de insertar la marca de tiempo") : `${t("Insertar marca de tiempo")} (T)`} disabled={!src || !!error || noNote} onclick={mark}><Icon name="note" size={14} />{t("Insertar marca de tiempo")}</button>
    {@render actions()}
  </div>

  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <div class="stage" role="region" aria-label={t("Reproductor")} tabindex="0" use:viewerFocus>
    {#if error}
      <div class="notice"><p>{error}</p>{@render fallback()}</div>
    {:else if !src}
      <p class="notice">{t("Cargando…")}</p>
    {:else if video}
      <!-- svelte-ignore a11y_media_has_caption -->
      <video bind:this={player} {src} controls preload="metadata" {onloadedmetadata} onerror={fail}></video>
    {:else}
      <div class="audio">
        <Icon name="file" size={44} />
        <p>{name}</p>
        <audio bind:this={player} {src} controls preload="metadata" {onloadedmetadata} onerror={fail} ontimeupdate={(e) => (time = e.currentTarget.currentTime)} ondurationchange={(e) => (duration = e.currentTarget.duration)}></audio>
        <!-- Los tiempos del reproductor nativo apenas se leen. -->
        <div class="time">{clock(time)} / {clock(duration || 0)}</div>
      </div>
    {/if}
  </div>
</div>

<style>
  .viewer { flex: 1; min-height: 0; display: flex; flex-direction: column; }
  .speeds { display: flex; flex-wrap: wrap; gap: 2px; }
  .stage { display: flex; padding: 16px; }
  video { margin: auto; max-width: 100%; max-height: 100%; min-height: 0; border-radius: 8px; background: #000; box-shadow: 0 2px 16px var(--shadow); }
  .audio { margin: auto; width: min(520px, 100%); text-align: center; color: var(--muted); }
  .audio p { color: var(--strong); font-size: 14px; overflow-wrap: anywhere; }
  audio { width: 100%; }
  .time { margin-top: 6px; font-size: 13px; color: var(--text); font-variant-numeric: tabular-nums; }
</style>
