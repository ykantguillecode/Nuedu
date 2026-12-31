<!-- Asistente de la bóveda y ajustes. Las asignaturas se guardan al momento; el resto al terminar. -->
<script lang="ts">
  import { untrack } from "svelte";
  import { ws } from "./workspace.svelte";
  import { periodo } from "./menu";
  import type { Feature, VaultConfig } from "./api";
  import Icon, { type IconName } from "./Icon.svelte";
  import { i18n, setLang, t } from "./i18n.svelte";
  import { setTheme, theme } from "./theme.svelte";
  import IntegrationSettings from "./IntegrationSettings.svelte";
  import PluginSettings from "./PluginSettings.svelte";

  let { open, onclose }: { open: boolean; onclose: () => void } = $props();

  const STEPS = $derived([t("Estudios"), t("Asignaturas"), t("Escritura"), t("Funciones"), t("Integración"), t("Plugins")]);
  const STUDIES = $derived([
    { id: "universidad", label: t("Universidad"), hint: t("Parciales") },
    { id: "instituto", label: t("Instituto"), hint: t("Trimestres") },
    { id: "libre", label: t("Por libre"), hint: t("Temas") },
  ] as const);
  const FEATURES = $derived<{ id: Feature; icon: IconName; label: string; hint: string }[]>([
    { id: "asignaturas", icon: "book", label: t("Asignaturas"), hint: t("Vista por asignatura y periodo") },
    { id: "favoritos", icon: "star", label: t("Favoritos"), hint: t("Marcar notas y carpetas") },
    { id: "etiquetas", icon: "tag", label: t("Etiquetas"), hint: t("Agrupar notas por tema") },
    { id: "esquema", icon: "map", label: t("Esquema"), hint: t("Mapa de los apartados de una nota") },
    { id: "importarPdf", icon: "pdf", label: t("Importar PDF"), hint: t("Convertir apuntes en PDF a notas") },
    { id: "repaso", icon: "tasks", label: t("Repaso"), hint: t("Tarjetas y exámenes a partir de tus apuntes") },
  ]);
  const THEMES = $derived([
    { id: "light", icon: "sun", label: t("Claro") },
    { id: "dark", icon: "moon", label: t("Oscuro") },
    { id: "system", icon: "monitor", label: t("Sistema") },
  ] as const);
  const defaults = (): VaultConfig => ({
    version: 1, estudios: "universidad", fuente: "display", tamano: 15, ancho: 780,
    funciones: { asignaturas: true, favoritos: true, etiquetas: true, esquema: true, importarPdf: true, repaso: true },
  });

  let el: HTMLDialogElement;
  let step = $state(0);
  let cfg = $state<VaultConfig>(defaults());
  let newName = $state("");
  const term = $derived(cfg.estudios === ws.config?.estudios ? periodo() : {
    varios: STUDIES.find((s) => s.id === cfg.estudios)!.hint,
  });

  $effect(() => {
    if (open && !el.open) {
      untrack(() => {
        step = 0;
        cfg = ws.config ? (JSON.parse(JSON.stringify(ws.config)) as VaultConfig) : defaults();
      });
      el.showModal();
    } else if (!open && el.open) el.close();
  });

  async function finish(config: VaultConfig) {
    if (await ws.saveConfig(config)) onclose();
  }
  // Omitir en una bóveda nueva guarda los valores por defecto para no volver a preguntar.
  const skip = () => (ws.needsSetup ? void finish(defaults()) : onclose());

  async function add() {
    const name = newName.trim();
    if (name && (await ws.createSubject(name))) newName = "";
  }
  async function remove(id: string, nombre: string) {
    if (await ws.confirm(t("¿Quitar la asignatura «{nombre}»? Las notas y carpetas se conservan.", { nombre }), t("Quitar asignatura"))) {
      await ws.deleteSubject(id);
    }
  }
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
        <h3>{t("¿Qué estudias?")}</h3>
        <p>{t("Solo cambia cómo se llaman los periodos de cada asignatura.")}</p>
        <div class="choices">
          {#each STUDIES as s (s.id)}
            <button class="choice" class:on={cfg.estudios === s.id} aria-pressed={cfg.estudios === s.id} onclick={() => (cfg.estudios = s.id)}>
              <b>{s.label}</b><small>{s.hint}</small>
            </button>
          {/each}
        </div>
      {:else if step === 1}
        <h3>{t("Tus asignaturas")}</h3>
        <p>{t("Detectadas en tus carpetas. Los cambios se guardan al momento y no mueven ninguna nota. Los {periodos} y sus fechas se editan en el inicio de cada asignatura.", { periodos: term.varios.toLowerCase() })}</p>
        <ul class="subjects">
          {#each ws.subjects as s (s.id)}
            <li>
              <input type="color" aria-label={t("Color de {nombre}", { nombre: s.nombre })} value={s.color || "#0078d4"} onchange={(e) => ws.updateSubject(s.id, { color: e.currentTarget.value })} />
              <input class="text" aria-label={t("Nombre de la asignatura")} value={s.nombre} onchange={async (e) => { const input = e.currentTarget; if (!(await ws.renameSubject(s.id, input.value))) input.value = ws.subjectById(s.id)?.nombre ?? input.value; }} />
              <button class="icon-btn" title={t("Quitar asignatura")} aria-label={t("Quitar «{nombre}»", { nombre: s.nombre })} onclick={() => remove(s.id, s.nombre)}><Icon name="trash" size={16} /></button>
            </li>
          {/each}
        </ul>
        <form onsubmit={(e) => { e.preventDefault(); void add(); }}>
          <input class="text" bind:value={newName} placeholder={t("Nueva asignatura")} aria-label={t("Nueva asignatura")} />
          <button class="btn" type="submit"><Icon name="plus" size={14} />{t("Añadir")}</button>
        </form>
      {:else if step === 2}
        <h3>{t("Cómo quieres leer y escribir")}</h3>
        <div class="choices two">
          <button class="choice" class:on={cfg.fuente === "display"} aria-pressed={cfg.fuente === "display"} onclick={() => (cfg.fuente = "display")}><b>Inter Display</b><small>{t("Limpia, sin remates")}</small></button>
          <button class="choice serif" class:on={cfg.fuente === "serif"} aria-pressed={cfg.fuente === "serif"} onclick={() => (cfg.fuente = "serif")}><b>Serif</b><small>{t("Para lecturas largas")}</small></button>
        </div>
        <label>{t("Tamaño")} <span>{cfg.tamano} px</span><input type="range" min="13" max="21" step="1" bind:value={cfg.tamano} /></label>
        <label>{t("Ancho de línea")} <span>{cfg.ancho} px</span><input type="range" min="600" max="1100" step="20" bind:value={cfg.ancho} /></label>
        <div class="sample" class:serif={cfg.fuente === "serif"} style:font-size="{cfg.tamano}px" style:max-width="{cfg.ancho}px">
          <strong>{t("Ciclo de Krebs")}</strong><br />
          {t("Oxida el acetil-CoA a CO₂ y genera poder reductor (NADH y FADH₂) para la cadena respiratoria.")}
        </div>
      {:else if step === 3}
        <h3>{t("Qué quieres ver")}</h3>
        <p>{t("Desactivar algo solo lo oculta: no borra datos y puedes recuperarlo en Ajustes.")}</p>
        <ul class="features">
          {#each FEATURES as f (f.id)}
            <li><label class="feature"><Icon name={f.icon} /><span><b>{f.label}</b><small>{f.hint}</small></span><input type="checkbox" bind:checked={cfg.funciones[f.id]} /></label></li>
          {/each}
        </ul>
      {:else if step === 4}
        <h3>{t("Integración")}</h3>
        <IntegrationSettings />
      {:else}
        <h3>{t("Plugins")}</h3>
        <PluginSettings />
      {/if}
    </div>

    <footer>
      <button class="btn ghost" onclick={skip}>{ws.needsSetup ? t("Omitir") : t("Cancelar")}</button>
      <span></span>
      {#if step > 0}<button class="btn" onclick={() => step--}>{t("Atrás")}</button>{/if}
      {#if step < STEPS.length - 1}
        {#if !ws.needsSetup}<button class="btn" onclick={() => finish(cfg)}>{t("Guardar")}</button>{/if}
        <button class="btn primary" onclick={() => step++}>{t("Siguiente")}</button>
      {:else}
        <button class="btn primary" onclick={() => finish(cfg)}>{ws.needsSetup ? t("Empezar") : t("Guardar")}</button>
      {/if}
    </footer>
  {/if}
</dialog>

<style>
  dialog { width: min(660px, calc(100vw - 32px)); height: min(600px, calc(100vh - 32px)); padding: 0; background: var(--side); color: var(--text); border: 1px solid var(--border); border-radius: 14px; box-shadow: 0 20px 60px var(--shadow); overflow: hidden; }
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
  h3 { margin: 0 0 4px; font-size: 15px; color: var(--strong); }
  p { margin: 0 0 16px; font-size: 13px; color: var(--muted); line-height: 1.5; }
  footer { display: flex; gap: 8px; padding: 12px 24px; border-top: 1px solid var(--border); }
  footer span { flex: 1; }
  .ghost { background: none; border-color: transparent; color: var(--muted); }
  .prefs { display: grid; grid-template-columns: auto 1fr; align-items: center; gap: 8px 14px; margin-bottom: 16px; padding-bottom: 14px; border-bottom: 1px solid var(--border); font-size: 13px; }
  .segmented { display: flex; flex-wrap: wrap; gap: 6px; }
  .choices { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
  .choices.two { grid-template-columns: 1fr 1fr; margin: 12px 0 18px; }
  .choice { display: flex; flex-direction: column; gap: 4px; padding: 16px 12px; text-align: left; background: var(--pane); border: 1px solid var(--border); border-radius: 10px; cursor: pointer; }
  .choice:hover { background: var(--raised); }
  .choice.on { border-color: var(--accent); box-shadow: 0 0 0 1px var(--accent); }
  .choice b { color: var(--strong); font-size: 14px; }
  .choice small, .feature small { color: var(--muted); font-size: 12px; }
  .serif { font-family: "Source Serif 4 Variable", Georgia, serif; font-variation-settings: normal; }
  ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
  .subjects li, form { display: flex; align-items: center; gap: 8px; }
  form { margin-top: 10px; }
  .text { flex: 1; min-width: 0; background: var(--pane); border: 1px solid var(--border); border-radius: 7px; padding: 6px 10px; font-size: 13px; }
  input[type="color"] { width: 34px; height: 32px; padding: 2px; border: 1px solid var(--border); border-radius: 7px; background: var(--pane); cursor: pointer; }
  label { display: grid; grid-template-columns: 1fr auto; gap: 4px; margin-bottom: 12px; font-size: 13px; }
  label span { color: var(--muted); }
  input[type="range"] { grid-column: 1 / -1; width: 100%; accent-color: var(--accent); }
  .sample { margin: 6px auto 0; padding: 14px 16px; background: var(--pane); border: 1px solid var(--border); border-radius: 10px; line-height: 1.7; }
  .feature { display: flex; align-items: center; gap: 12px; margin: 0; padding: 8px 12px; background: var(--pane); border: 1px solid var(--border); border-radius: 9px; cursor: pointer; }
  .feature span { flex: 1; display: flex; flex-direction: column; color: var(--text); }
  .feature input { width: 16px; height: 16px; accent-color: var(--accent); }
</style>
