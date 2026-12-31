<!-- Repaso espaciado de las tarjetas de un ámbito. -->
<script module lang="ts">
  import type { Cola } from "./api/estudio";
  // Cambiar de pestaña destruye la vista: la sesión sobrevive aquí, por id de pestaña.
  type Sesion = { cola: Cola | null; visible: boolean; hechas: number; descartada: string | null; error: string; ocupado: boolean };
  const sesiones = new Map<number, Sesion>();
</script>

<script lang="ts">
  import { untrack } from "svelte";
  import Select from "./Select.svelte";
  import { estudio, type Calificacion, type Tarjeta } from "./api/estudio";
  import { ambitoDe, ambitos, cambiarAmbito, consigna, guardarTodo, hoy, html, irALinea } from "./features/estudio";
  import { t, tError } from "./i18n.svelte";
  import type { Tab } from "./workspace.svelte";

  const NUEVAS = 20;
  let { tab }: { tab: Tab } = $props();

  const id = untrack(() => tab.id);
  const previa = sesiones.get(id);
  let s = $state<Sesion>(previa ?? { cola: null, visible: false, hechas: 0, descartada: null, error: "", ocupado: false });
  sesiones.set(id, untrack(() => s));
  if (!previa) void cargar();

  const carta = $derived(s.cola?.tarjetas[0]);
  const botones: { c: Calificacion; texto: () => string }[] = [
    { c: "Otra", texto: () => t("Otra vez") },
    { c: "Dificil", texto: () => t("Difícil") },
    { c: "Bien", texto: () => t("Bien") },
    { c: "Facil", texto: () => t("Fácil") },
  ];

  async function accion(fn: () => Promise<void>) {
    if (s.ocupado) return;
    s.ocupado = true;
    s.error = "";
    try { await fn(); } catch (e) { s.error = tError(e); }
    s.ocupado = false;
  }

  function cargar() {
    return accion(async () => {
      s.cola = null;
      s.visible = false;
      await guardarTodo();
      s.cola = await estudio.cardsQueue(ambitoDe(tab), hoy(), NUEVAS);
    });
  }

  function calificar(c: Calificacion) {
    const actual = carta;
    if (!actual || !s.visible) return;
    void accion(async () => {
      await estudio.cardsGrade(actual.id, c, hoy());
      const resto = s.cola!.tarjetas.slice(1);
      // "Otra vez" vuelve al final de la sesión.
      if (c === "Otra") resto.push(actual);
      else s.hechas++;
      s.cola!.tarjetas = resto;
      s.visible = false;
      s.descartada = null;
    });
  }

  function descartar() {
    const actual = carta;
    if (!actual) return;
    void accion(async () => {
      await estudio.cardsSuspend(actual.id, true);
      s.cola!.tarjetas = s.cola!.tarjetas.slice(1);
      s.visible = false;
      s.descartada = actual.id;
    });
  }

  function recuperar() {
    const idCarta = s.descartada;
    if (!idCarta) return;
    void accion(async () => {
      await estudio.cardsSuspend(idCarta, false);
      s.descartada = null;
    }).then(cargar);
  }

  function ambito(valor: string) {
    if (!cambiarAmbito(tab, "repaso", valor)) return;
    s.hechas = 0;
    s.descartada = null;
    void cargar();
  }

  function tecla(e: KeyboardEvent) {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.repeat || !carta) return;
    const el = e.target as HTMLElement;
    if (document.querySelector("dialog[open]") || el.closest("input,textarea,.cm-editor,.sel-btn,.sel-pop")) return;
    if (!s.visible && (e.key === " " || e.key === "Enter") && !el.closest("button")) { e.preventDefault(); s.visible = true; }
    else if (s.visible && /^[1-4]$/.test(e.key)) { e.preventDefault(); calificar(botones[+e.key - 1].c); }
    else if (e.key.toLowerCase() === "d") { e.preventDefault(); descartar(); }
  }
</script>

<svelte:window onkeydown={tecla} />

{#snippet origen(c: Tarjeta)}
  <button class="link" onclick={() => irALinea(c.nota, c.linea)} title={t("Abrir la nota por esta línea")}>
    {c.nota.split("/").pop()?.replace(/\.md$/i, "")}{c.contexto ? ` › ${c.contexto}` : ""}
  </button>
{/snippet}

<section class="vista" aria-label={tab.name}>
  <header>
    <div class="ambito"><Select disabled={s.ocupado} value={tab.path.slice("repaso:".length)} label={t("Ámbito")} options={ambitos(ambitoDe(tab))} onchange={ambito} /></div>
    {#if s.cola}
      <p class="muted" role="status">{t("Quedan: {n} · hechas: {hechas} · total: {total}", { n: s.cola.tarjetas.length, hechas: s.hechas, total: s.cola.total })}</p>
    {/if}
  </header>

  {#if s.error}<p class="error" role="alert">{s.error}</p>{/if}

  {#if carta}
    <article class="carta">
      <p class="consigna">{consigna(carta.tipo)}</p>
      <div class="texto pregunta">{@html html(carta.pregunta)}</div>
      {#if s.visible}
        <hr />
        <div class="texto" aria-live="polite">{@html html(carta.respuesta)}</div>
      {/if}
      {@render origen(carta)}
    </article>

    <div class="botones">
      {#if s.visible}
        {#each botones as b, i (b.c)}
          <button class="btn" disabled={s.ocupado} aria-keyshortcuts={String(i + 1)} onclick={() => calificar(b.c)}>{b.texto()} <kbd>{i + 1}</kbd></button>
        {/each}
      {:else}
        <button class="btn primary" onclick={() => (s.visible = true)}>{t("Mostrar respuesta")} <kbd>{t("Espacio")}</kbd></button>
      {/if}
    </div>
    <div class="botones">
      <button class="link" disabled={s.ocupado} aria-keyshortcuts="d" onclick={descartar}>{t("Descartar tarjeta")} <kbd>D</kbd></button>
    </div>
  {:else if s.cola}
    <div class="vacio">
      {#if s.cola.total === 0}
        <h2>{t("No hay tarjetas")}</h2>
        <p class="muted">{t("Salen de tus apuntes: definiciones, listas, tablas y fórmulas. También puedes escribir")} <code>pregunta :: respuesta</code>.</p>
      {:else}
        <h2>{t("Repaso terminado")}</h2>
        <p class="muted">{t("Tarjetas repasadas: {n}", { n: s.hechas })}</p>
      {/if}
      <button class="btn" disabled={s.ocupado} onclick={cargar}>{t("Buscar más tarjetas")}</button>
    </div>
  {:else if !s.error}
    <p class="muted" role="status">{t("Preparando tarjetas…")}</p>
  {:else}
    <button class="btn" onclick={cargar}>{t("Reintentar")}</button>
  {/if}

  {#if s.descartada}
    <p class="muted" role="status">{t("Tarjeta descartada.")} <button class="link" disabled={s.ocupado} onclick={recuperar}>{t("Deshacer")}</button></p>
  {/if}
</section>

<style>
  .vista { height: 100%; overflow: auto; box-sizing: border-box; max-width: 760px; margin: 0 auto; padding: 24px clamp(16px, 4vw, 36px) 48px; display: flex; flex-direction: column; gap: 14px; }
  header { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; }
  .ambito { width: min(280px, 100%); }
  .muted { margin: 0; color: var(--muted); font-size: 13px; }
  .error { margin: 0; color: var(--danger-text); font-size: 13px; }
  .carta { flex-shrink: 0; background: var(--side); border: 1px solid var(--border); border-radius: 12px; padding: 22px 24px; display: flex; flex-direction: column; gap: 12px; }
  .consigna { margin: 0; font-size: 12px; letter-spacing: .06em; text-transform: uppercase; color: var(--muted); font-weight: 600; }
  .texto { white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.6; font-size: 15px; }
  .pregunta { font-size: 20px; color: var(--strong); }
  hr { width: 100%; margin: 0; border: 0; border-top: 1px solid var(--line); }
  .botones { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; }
  .vacio { text-align: center; display: flex; flex-direction: column; align-items: center; gap: 10px; padding-top: 32px; }
  h2 { margin: 0; color: var(--strong); font-size: 22px; }
  kbd { font-size: 11px; opacity: .7; border: 1px solid currentColor; border-radius: 4px; padding: 0 4px; }
  .link { align-self: flex-start; background: none; border: 0; padding: 2px 0; font-size: 12px; color: var(--muted); cursor: pointer; text-align: left; overflow-wrap: anywhere; }
  .link:hover { color: var(--strong); text-decoration: underline; }
  .botones .link { align-self: center; }
</style>
