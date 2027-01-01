<!-- Ajustes: navegación a la izquierda y una fila por ajuste. Todo se aplica al momento. -->
<script lang="ts">
  import { untrack } from "svelte";
  import type { VaultConfig } from "./api";
  import { i18n, setLang, t, type Lang } from "./i18n.svelte";
  import Icon, { type IconName } from "./Icon.svelte";
  import IntegrationSettings from "./IntegrationSettings.svelte";
  import PluginSettings from "./PluginSettings.svelte";
  import Select from "./Select.svelte";
  import Asignaturas from "./settings/Asignaturas.svelte";
  import { defaults } from "./settings/defaults";
  import Escritura from "./settings/Escritura.svelte";
  import Estudios from "./settings/Estudios.svelte";
  import Funciones from "./settings/Funciones.svelte";
  import Latex from "./settings/Latex.svelte";
  import Semantica from "./settings/Semantica.svelte";
  import Vision from "./settings/Vision.svelte";
  import { setTheme, theme, type Theme } from "./theme.svelte";
  import { ws } from "./workspace.svelte";

  const SECTIONS = $derived<{ id: string; icon: IconName; label: string; vault: boolean }[]>([
    { id: "general", icon: "settings", label: t("General"), vault: false },
    { id: "escritura", icon: "edit", label: t("Escritura"), vault: true },
    { id: "asignaturas", icon: "book", label: t("Estudios y asignaturas"), vault: true },
    { id: "funciones", icon: "tasks", label: t("Funciones"), vault: true },
    { id: "integracion", icon: "monitor", label: t("Integración"), vault: true },
    { id: "herramientas", icon: "download", label: t("Herramientas locales"), vault: false },
    { id: "plugins", icon: "code", label: t("Plugins"), vault: true },
    { id: "atajos", icon: "list", label: t("Atajos de teclado"), vault: false },
  ]);

  // La tabla del README más los atajos de la barra de menús.
  const SHORTCUTS = $derived<[string, string][]>([
    [t("Menú principal"), "F10 / Alt"],
    [t("Nueva nota"), "Ctrl+N"],
    [t("Guardar / cerrar pestaña"), "Ctrl+S / Ctrl+W"],
    [t("Abrir carpeta"), "Ctrl+O"],
    [t("Ajustes"), "Ctrl+,"],
    [t("Barra lateral"), "Ctrl+\\"],
    [t("Cambiar de pestaña"), "Ctrl+Tab, Ctrl+Mayús+Tab"],
    [t("Buscar en la nota"), "Ctrl+F / Ctrl+H"],
    [t("Buscar en la bóveda"), "Ctrl+Mayús+F"],
    [t("Propiedades / esquema"), "Ctrl+Alt+B / Ctrl+M"],
    [t("Negrita, cursiva, tachado"), "Ctrl+B, Ctrl+I, Ctrl+Mayús+X"],
    [t("Títulos 1-3"), "Ctrl+Alt+1, 2, 3"],
    [t("Viñetas, numerada, tareas"), "Ctrl+Mayús+8, 7, 9"],
    [t("Cita / bloque de código"), "Ctrl+Mayús+. / Ctrl+Alt+C"],
    [t("Enlace / imagen / fórmula en línea"), "Ctrl+K / Ctrl+Alt+I / Ctrl+Alt+M"],
  ]);

  let el: HTMLDialogElement;
  let nav = $state<HTMLElement>();
  let cfg = $state<VaultConfig>(defaults());
  let error = $state("");

  const open = $derived(ws.settings !== null);
  const section = $derived(SECTIONS.find((s) => s.id === ws.settings && (!s.vault || ws.vaultRoot)) ?? SECTIONS[0]);
  const saved = () => (ws.config ? (JSON.parse(JSON.stringify(ws.config)) as VaultConfig) : defaults());

  $effect(() => {
    if (open && !el.open) {
      untrack(() => { cfg = saved(); error = ""; });
      el.showModal();
      queueMicrotask(() => nav?.querySelector<HTMLElement>("[aria-current]")?.focus());
    } else if (!open && el.open) el.close();
  });

  async function save() {
    if (await ws.saveConfig($state.snapshot(cfg))) error = "";
    else {
      error = ws.status;
      cfg = saved();
    }
  }
</script>

<dialog bind:this={el} aria-labelledby="settings-title" oncancel={(e) => { e.preventDefault(); ws.settings = null; }}>
  {#if open}
    <header>
      <h2 id="settings-title">{t("Ajustes")}</h2>
      <button class="icon-btn" title={t("Cerrar (Esc)")} aria-label={t("Cerrar")} onclick={() => (ws.settings = null)}><Icon name="x" size={16} /></button>
    </header>
    <div class="cols">
      <nav aria-label={t("Secciones")} bind:this={nav}>
        {#each SECTIONS as s (s.id)}
          <button aria-current={section.id === s.id ? "page" : undefined} disabled={s.vault && !ws.vaultRoot} onclick={() => { cfg = saved(); error = ""; ws.settings = s.id; }}>
            <Icon name={s.icon} size={15} />{s.label}
          </button>
        {/each}
      </nav>
      <section class="panel" aria-label={section.label}>
        <h3>{section.label}</h3>
        {#if error}<p class="error" role="alert">{error}</p>{/if}
        {#if section.id === "general"}
          <div class="fila">
            <div><b>{t("Idioma")}</b><small>{t("De la aplicación, no de la bóveda.")}</small></div>
            <Select value={i18n.lang} label={t("Idioma")} options={[{ value: "es", label: "Español" }, { value: "en", label: "English" }]} onchange={(v) => setLang(v as Lang)} />
          </div>
          <div class="fila">
            <div><b>{t("Apariencia")}</b><small>{t("«Sistema» sigue al del escritorio.")}</small></div>
            <Select value={theme.pref} label={t("Apariencia")} options={[{ value: "light", label: t("Claro") }, { value: "dark", label: t("Oscuro") }, { value: "system", label: t("Sistema") }]} onchange={(v) => setTheme(v as Theme)} />
          </div>
        {:else if section.id === "escritura"}
          <Escritura bind:cfg oncommit={save} rows />
        {:else if section.id === "asignaturas"}
          <Estudios bind:cfg oncommit={save} rows />
          <Asignaturas />
        {:else if section.id === "funciones"}
          <p>{t("Desactivar algo solo lo oculta: no borra datos y puedes recuperarlo en Ajustes.")}</p>
          <Funciones bind:cfg oncommit={save} />
        {:else if section.id === "integracion"}
          <IntegrationSettings />
        {:else if section.id === "herramientas"}
          <Semantica />
          <Latex />
          <Vision />
        {:else if section.id === "plugins"}
          <PluginSettings />
        {:else}
          <table>
            <thead><tr><th scope="col">{t("Acción")}</th><th scope="col">{t("Atajo")}</th></tr></thead>
            <tbody>
              {#each SHORTCUTS as [action, keys] (action)}
                <tr><td>{action}</td><td><kbd>{keys.replaceAll("Mayús", t("Mayús"))}</kbd></td></tr>
              {/each}
            </tbody>
          </table>
        {/if}
      </section>
    </div>
  {/if}
</dialog>

<style>
  dialog { width: min(820px, calc(100vw - 32px)); max-width: none; height: min(600px, calc(100vh - 80px)); padding: 0; background: var(--pane); color: var(--text); border: 1px solid var(--line); border-radius: 10px; box-shadow: 0 20px 60px var(--shadow); overflow: hidden; }
  dialog[open] { display: flex; flex-direction: column; }
  dialog::backdrop { background: var(--backdrop); }
  header { display: flex; align-items: center; justify-content: space-between; padding: 8px 8px 8px 16px; background: var(--side); border-bottom: 1px solid var(--border); }
  h2 { margin: 0; font-size: 14px; color: var(--strong); }
  .cols { flex: 1; min-height: 0; display: flex; }
  nav { width: 190px; flex-shrink: 0; overflow: auto; padding: 8px 6px; background: var(--side); border-right: 1px solid var(--border); }
  nav button { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 28px; padding: 3px 8px; background: none; border: 0; border-radius: 5px; font-size: 13px; text-align: left; cursor: pointer; }
  nav button:hover:not(:disabled) { background: var(--hover); }
  nav button[aria-current] { background: var(--active); color: var(--strong); }
  nav button:disabled { opacity: .4; cursor: default; }
  .panel { flex: 1; min-width: 0; overflow: auto; padding: 16px 24px 24px; }
  h3 { margin: 0 0 8px; font-size: 17px; color: var(--strong); }
  .panel :global(p) { margin: 0 0 12px; font-size: 13px; color: var(--muted); line-height: 1.5; }
  .panel .error { color: var(--danger-text); }
  /* Una fila por ajuste, sin tarjetas. */
  .panel :global(.fila) { display: flex; align-items: center; gap: 16px; margin: 0; padding: 10px 0; border-bottom: 1px solid var(--border); font-size: 13px; }
  .panel :global(.fila > div:first-child) { flex: 1; min-width: 0; display: flex; flex-direction: column; }
  .panel :global(.fila > b) { flex: 1; font-weight: 600; }
  .panel :global(.fila > input[type="range"]) { width: min(200px, 40%); order: 1; }
  .panel :global(.fila > span) { min-width: 56px; text-align: right; }
  .panel :global(.fila > .sel-btn) { width: 170px; flex-shrink: 0; }
  .panel :global(.fila small), .panel :global(.features small) { color: var(--muted); font-size: 12px; }
  .panel :global(.subjects) { margin-top: 12px; }
  .panel :global(.features) { list-style: none; margin: 0; padding: 0; }
  .panel :global(.features label) { display: flex; align-items: center; gap: 12px; padding: 9px 0; border-bottom: 1px solid var(--border); font-size: 13px; cursor: pointer; }
  .panel :global(.features label span) { flex: 1; display: flex; flex-direction: column; }
  .panel :global(.features input) { width: 18px; height: 18px; accent-color: var(--accent); }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { padding: 6px 0; border-bottom: 1px solid var(--border); text-align: left; }
  th { color: var(--muted); font-weight: 600; font-size: 12px; }
  th:last-child, td:last-child { text-align: right; }
  kbd { font: inherit; color: var(--muted); }
  @media (max-width: 620px) {
    .cols { flex-direction: column; }
    nav { width: auto; display: flex; gap: 2px; border-right: 0; border-bottom: 1px solid var(--border); overflow-x: auto; }
    nav button { width: auto; flex-shrink: 0; white-space: nowrap; }
    .panel { padding: 12px 14px 20px; }
  }
</style>
