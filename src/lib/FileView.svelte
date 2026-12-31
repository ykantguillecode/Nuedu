<!-- Hueco del paquete D. -->
<script lang="ts">
  import { t } from "./i18n.svelte";
  import type { Tab } from "./workspace.svelte";

  let { tab }: { tab: Tab } = $props();
</script>

<p aria-label={tab.name}>{t("No implementado")}</p>
