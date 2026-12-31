<!-- Pestaña de un plugin: hueco sobre el que se coloca su iframe. -->
<script lang="ts">
  import { t } from "./i18n.svelte";
  import { estado, mount } from "./plugins/runtime.svelte";
  import type { Tab } from "./workspace.svelte";

  let { tab }: { tab: Tab } = $props();
  let slot: HTMLDivElement;
  let missing = $state(false);

  $effect(() => {
    estado.version; // se recoloca al recargar los plugins
    const unmount = mount(tab.path.slice("plugin:".length), slot);
    missing = !unmount;
    return unmount ?? undefined;
  });
</script>

<div bind:this={slot} class="slot" aria-label={tab.name} role="group">
  {#if missing}<p>{t("El plugin no está activo")}</p>{/if}
</div>

<style>
  .slot { height: 100%; min-width: 0; }
  p { margin: 0; padding: 24px; text-align: center; color: var(--muted); font-size: 13px; }
</style>
