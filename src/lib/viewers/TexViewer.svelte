<!-- Documento LaTeX. Provisional. -->
<script lang="ts">
  import type { Snippet } from "svelte";
  import { t } from "../i18n.svelte";

  let { name, actions, fallback }: { path: string; name: string; actions: Snippet; fallback: Snippet } = $props();
</script>

<div class="vbar"><span class="grow">{name}</span>{@render actions()}</div>
<div class="stage"><div class="notice"><p>{t("Aún no disponible")}</p>{@render fallback()}</div></div>
