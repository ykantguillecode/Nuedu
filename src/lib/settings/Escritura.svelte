<!-- Fuente, tamaño y ancho de la nota, con muestra. -->
<script lang="ts">
  import type { VaultConfig } from "../api";
  import { t } from "../i18n.svelte";
  import Select from "../Select.svelte";

  let { cfg = $bindable(), oncommit = () => {}, rows = false }: { cfg: VaultConfig; oncommit?: () => void; rows?: boolean } = $props();

  function font(fuente: VaultConfig["fuente"]) {
    cfg.fuente = fuente;
    oncommit();
  }
</script>

{#if rows}
  <div class="fila">
    <div><b>{t("Letra")}</b><small>{cfg.fuente === "serif" ? t("Para lecturas largas") : t("Limpia, sin remates")}</small></div>
    <Select value={cfg.fuente} label={t("Letra")} options={[{ value: "display", label: "Inter Display" }, { value: "serif", label: "Serif" }]} onchange={(v) => font(v as VaultConfig["fuente"])} />
  </div>
{:else}
  <h3>{t("Cómo quieres leer y escribir")}</h3>
  <div class="choices two">
    <button class="choice" class:on={cfg.fuente === "display"} aria-pressed={cfg.fuente === "display"} onclick={() => font("display")}><b>Inter Display</b><small>{t("Limpia, sin remates")}</small></button>
    <button class="choice serif" class:on={cfg.fuente === "serif"} aria-pressed={cfg.fuente === "serif"} onclick={() => font("serif")}><b>Serif</b><small>{t("Para lecturas largas")}</small></button>
  </div>
{/if}
<!-- `input` solo previsualiza; se guarda al soltar (`change`). -->
<label class:fila={rows}><b>{t("Tamaño")}</b> <span>{cfg.tamano} px</span><input type="range" min="13" max="21" step="1" bind:value={cfg.tamano} onchange={oncommit} /></label>
<label class:fila={rows}><b>{t("Ancho de línea")}</b> <span>{cfg.ancho} px</span><input type="range" min="600" max="1100" step="20" bind:value={cfg.ancho} onchange={oncommit} /></label>
<div class="sample" class:serif={cfg.fuente === "serif"} style:font-size="{cfg.tamano}px" style:max-width="{cfg.ancho}px">
  <strong>{t("Ciclo de Krebs")}</strong><br />
  {t("Oxida el acetil-CoA a CO₂ y genera poder reductor (NADH y FADH₂) para la cadena respiratoria.")}
</div>

<style>
  label:not(.fila) { display: grid; grid-template-columns: 1fr auto; gap: 4px; margin-bottom: 12px; font-size: 13px; }
  label:not(.fila) b { font-weight: 400; }
  label:not(.fila) input { grid-column: 1 / -1; width: 100%; }
  label span { color: var(--muted); }
  input { accent-color: var(--accent); }
  .serif { font-family: "Source Serif 4 Variable", Georgia, serif; font-variation-settings: normal; }
  .sample { margin: 12px auto 0; padding: 14px 16px; background: var(--pane); border: 1px solid var(--border); border-radius: 10px; line-height: 1.7; }
</style>
