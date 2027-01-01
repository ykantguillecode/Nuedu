<!-- Tipo de estudios: tarjetas en el asistente, una fila en Ajustes. -->
<script lang="ts">
  import type { VaultConfig } from "../api";
  import { t } from "../i18n.svelte";
  import Select from "../Select.svelte";

  let { cfg = $bindable(), oncommit = () => {}, rows = false }: { cfg: VaultConfig; oncommit?: () => void; rows?: boolean } = $props();

  const STUDIES = $derived([
    { id: "universidad", label: t("Universidad"), hint: t("Parciales") },
    { id: "instituto", label: t("Instituto"), hint: t("Trimestres") },
    { id: "libre", label: t("Por libre"), hint: t("Temas") },
  ] as const);

  function choose(id: VaultConfig["estudios"]) {
    cfg.estudios = id;
    oncommit();
  }
</script>

{#if rows}
  <div class="fila">
    <div><b>{t("Tipo de estudios")}</b><small>{t("Solo cambia cómo se llaman los periodos de cada asignatura.")}</small></div>
    <Select value={cfg.estudios} label={t("Tipo de estudios")} options={STUDIES.map((s) => ({ value: s.id, label: s.label }))} onchange={(v) => choose(v as VaultConfig["estudios"])} />
  </div>
{:else}
  <h3>{t("¿Qué estudias?")}</h3>
  <p>{t("Solo cambia cómo se llaman los periodos de cada asignatura.")}</p>
  <div class="choices">
    {#each STUDIES as s (s.id)}
      <button class="choice" class:on={cfg.estudios === s.id} aria-pressed={cfg.estudios === s.id} onclick={() => choose(s.id)}>
        <b>{s.label}</b><small>{s.hint}</small>
      </button>
    {/each}
  </div>
{/if}
