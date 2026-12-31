<!-- Vista de las pestañas que no son nota ni inicio de asignatura. -->
<script lang="ts">
  import ExamView from "./ExamView.svelte";
  import FileView from "./FileView.svelte";
  import PluginView from "./PluginView.svelte";
  import ReviewView from "./ReviewView.svelte";
  import type { Tab } from "./workspace.svelte";

  let { tab }: { tab: Tab } = $props();
</script>

{#if tab.kind === "file"}<FileView {tab} />
{:else if tab.kind === "repaso"}<ReviewView {tab} />
{:else if tab.kind === "examen"}<ExamView {tab} />
{:else if tab.kind === "plugin"}<PluginView {tab} />
{/if}
