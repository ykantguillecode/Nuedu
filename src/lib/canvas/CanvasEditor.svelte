<!-- Lienzo. Provisional: de momento se ve como imagen. -->
<script lang="ts">
  import type { Snippet } from "svelte";
  import ImageViewer from "../viewers/ImageViewer.svelte";

  let props: { path: string; name: string; version: number; actions: Snippet; fallback: Snippet } = $props();
</script>

<ImageViewer {...props} />
