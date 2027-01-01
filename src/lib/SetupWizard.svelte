<!-- Asistente de una bóveda nueva. Los mismos ajustes se cambian después en Archivo > Ajustes. -->
<script lang="ts">
  import { ws } from "./workspace.svelte";
  import { periodo } from "./menu";
  import type { VaultConfig } from "./api";
  import Icon from "./Icon.svelte";
  import { i18n, setLang, t } from "./i18n.svelte";
  import { setTheme, theme } from "./theme.svelte";
  import Estudios from "./settings/Estudios.svelte";
  import Asignaturas from "./settings/Asignaturas.svelte";
  import Escritura from "./settings/Escritura.svelte";
  import Funciones from "./settings/Funciones.svelte";
  import { defaults } from "./settings/defaults";

  let { open }: { open: boolean } = $props();

  const STEPS = $derived([t("Estudios"), t("Asignaturas"), t("Escritura"), t("Funciones")]);
  const THEMES = $derived([
    { id: "light", icon: "sun", label: t("Claro") },
    { id: "dark", icon: "moon", label: t("Oscuro") },
    { id: "system", icon: "monitor", label: t("Sistema") },
  ] as const);

  let el: HTMLDialogElement;
  let step = $state(0);
  let cfg = $state<VaultConfig>(defaults());
  const term = $derived(cfg.estudios === ws.config?.estudios ? periodo() : {
    varios: { universidad: t("Parciales"), instituto: t("Trimestres"), libre: t("Temas") }[cfg.estudios],
  });

  $effect(() => {
    if (open && !el.open) {
      step = 0;
      cfg = defaults();
      el.showModal();
    } else if (!open && el.open) el.close();
  });

  const finish = (config: VaultConfig) => void ws.saveConfig(config);
  // Omitir guarda los valores por defecto para no volver a preguntar.
  const skip = () => finish(defaults());
</script>

<dialog bind:this={el} aria-label={t("Configurar la bóveda")} oncancel={(e) => { e.preventDefault(); skip(); }}>
  {#if open}
    <header>
      <h2>{t("Configura «{nombre}»", { nombre: ws.vaultName })}</h2>
      <ol>
        {#each STEPS as name, i (i)}
          <li><button class:on={i === step} class:done={i < step} aria-current={i === step ? "step" : undefined} onclick={() => (step = i)}><span>{i + 1}</span>{name}</button></li>
        {/each}
      </ol>
    </header>

    <div class="body">
      {#if step === 0}
        <div class="prefs">
          <span id="pref-tema">{t("Apariencia")}</span>
          <div class="segmented" role="group" aria-labelledby="pref-tema">
            {#each THEMES as o (o.id)}
              <button class="btn" class:primary={theme.pref === o.id} aria-pressed={theme.pref === o.id} onclick={() => setTheme(o.id)}><Icon name={o.icon} size={14} />{o.label}</button>
            {/each}
          </div>
          <span id="pref-idioma">{t("Idioma")}</span>
          <div class="segmented" role="group" aria-labelledby="pref-idioma">
            <button class="btn" lang="es" class:primary={i18n.lang === "es"} aria-pressed={i18n.lang === "es"} onclick={() => setLang("es")}>Español</button>
            <button class="btn" lang="en" class:primary={i18n.lang === "en"} aria-pressed={i18n.lang === "en"} onclick={() => setLang("en")}>English</button>
          </div>
        </div>
        <Estudios bind:cfg />
      {:else if step === 1}
        <h3>{t("Tus asignaturas")}</h3>
        <p>{t("Detectadas en tus carpetas. Los cambios se guardan al momento y no mueven ninguna nota. Los {periodos} y sus fechas se editan en el inicio de cada asignatura.", { periodos: term.varios.toLowerCase() })}</p>
        <Asignaturas />
      {:else if step === 2}
        <Escritura bind:cfg />
      {:else}
        <h3>{t("Qué quieres ver")}</h3>
        <p>{t("Desactivar algo solo lo oculta: no borra datos y puedes recuperarlo en Ajustes.")}</p>
        <Funciones bind:cfg />
        <p class="later">{t("Podrás cambiarlo en Archivo > Ajustes")}</p>
      {/if}
    </div>

    <footer>
      <button class="btn ghost" onclick={skip}>{t("Omitir")}</button>
      <span></span>
      {#if step > 0}<button class="btn" onclick={() => step--}>{t("Atrás")}</button>{/if}
      {#if step < STEPS.length - 1}
        <button class="btn primary" onclick={() => step++}>{t("Siguiente")}</button>
      {:else}
        <button class="btn primary" onclick={() => finish(cfg)}>{t("Empezar")}</button>
      {/if}
    </footer>
  {/if}
</dialog>

<style>
  dialog { width: min(660px, calc(100vw - 32px)); height: min(600px, calc(100vh - 80px)); padding: 0; background: var(--side); color: var(--text); border: 1px solid var(--border); border-radius: 14px; box-shadow: 0 20px 60px var(--shadow); overflow: hidden; }
  dialog[open] { display: flex; flex-direction: column; }
  dialog::backdrop { background: var(--backdrop); }
  header { padding: 20px 24px 0; }
  h2 { margin: 0 0 14px; font-size: 18px; color: var(--strong); }
  ol { display: flex; flex-wrap: wrap; gap: 4px; margin: 0; padding: 0; list-style: none; border-bottom: 1px solid var(--border); }
  ol button { display: flex; align-items: center; gap: 6px; padding: 6px 8px 8px; background: none; border: 0; border-bottom: 2px solid transparent; color: var(--muted); font-size: 12px; cursor: pointer; }
  ol button span { display: grid; place-items: center; width: 18px; height: 18px; border-radius: 50%; background: var(--raised); font-size: 11px; }
  ol button.on { color: var(--strong); border-bottom-color: var(--accent); }
  ol button.on span, ol button.done span { background: var(--accent); color: var(--on-accent); }
  .body { flex: 1; min-height: 0; overflow: auto; padding: 16px 24px; }
  .body :global(h3) { margin: 0 0 4px; font-size: 15px; color: var(--strong); }
  .body :global(p) { margin: 0 0 16px; font-size: 13px; color: var(--muted); line-height: 1.5; }
  .body .later { margin: 12px 0 0; }
  footer { display: flex; gap: 8px; padding: 12px 24px; border-top: 1px solid var(--border); }
  footer span { flex: 1; }
  .ghost { background: none; border-color: transparent; color: var(--muted); }
  .prefs { display: grid; grid-template-columns: auto 1fr; align-items: center; gap: 8px 14px; margin-bottom: 16px; padding-bottom: 14px; border-bottom: 1px solid var(--border); font-size: 13px; }
  .segmented { display: flex; flex-wrap: wrap; gap: 6px; }
  .body :global(.choices) { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
  .body :global(.choices.two) { grid-template-columns: 1fr 1fr; margin: 12px 0 18px; }
  .body :global(.choice) { display: flex; flex-direction: column; gap: 4px; padding: 16px 12px; text-align: left; background: var(--pane); border: 1px solid var(--border); border-radius: 10px; cursor: pointer; }
  .body :global(.choice:hover) { background: var(--raised); }
  .body :global(.choice.on) { border-color: var(--accent); box-shadow: 0 0 0 1px var(--accent); }
  .body :global(.choice b) { color: var(--strong); font-size: 14px; }
  .body :global(.choice small), .body :global(.feature small) { color: var(--muted); font-size: 12px; }
  .body :global(.features) { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
  .body :global(.feature) { display: flex; align-items: center; gap: 12px; padding: 8px 12px; background: var(--pane); border: 1px solid var(--border); border-radius: 9px; cursor: pointer; }
  .body :global(.feature span) { flex: 1; display: flex; flex-direction: column; color: var(--text); font-size: 13px; }
  .body :global(.feature input) { width: 16px; height: 16px; accent-color: var(--accent); }
</style>
