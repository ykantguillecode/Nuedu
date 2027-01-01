<!-- Funciones que se pueden ocultar. -->
<script lang="ts">
  import type { Feature, VaultConfig } from "../api";
  import Icon, { type IconName } from "../Icon.svelte";
  import { t } from "../i18n.svelte";

  let { cfg = $bindable(), oncommit = () => {} }: { cfg: VaultConfig; oncommit?: () => void } = $props();

  const FEATURES = $derived<{ id: Feature; icon: IconName; label: string; hint: string }[]>([
    { id: "asignaturas", icon: "book", label: t("Asignaturas"), hint: t("Vista por asignatura y periodo") },
    { id: "favoritos", icon: "star", label: t("Favoritos"), hint: t("Marcar notas y carpetas") },
    { id: "etiquetas", icon: "tag", label: t("Etiquetas"), hint: t("Agrupar notas por tema") },
    { id: "esquema", icon: "map", label: t("Esquema"), hint: t("Mapa de los apartados de una nota") },
    { id: "importarPdf", icon: "pdf", label: t("Importar PDF"), hint: t("Convertir apuntes en PDF a notas") },
    { id: "repaso", icon: "tasks", label: t("Repaso"), hint: t("Tarjetas y exámenes a partir de tus apuntes") },
  ]);
</script>

<ul class="features">
  {#each FEATURES as f (f.id)}
    <li><label class="feature"><Icon name={f.icon} /><span><b>{f.label}</b><small>{f.hint}</small></span><input type="checkbox" bind:checked={cfg.funciones[f.id]} onchange={oncommit} /></label></li>
  {/each}
</ul>
