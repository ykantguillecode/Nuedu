<!-- Barra de título propia. El arrastre y el doble clic para maximizar los hace Tauri
     (`data-tauri-drag-region`); los bordes redimensionan solos. -->
<script lang="ts">
  import { onMount } from "svelte";
  import { getCurrentWindow } from "@tauri-apps/api/window";
  import { t } from "./i18n.svelte";
  import Icon from "./Icon.svelte";
  import MenuBar from "./MenuBar.svelte";
  import { ws } from "./workspace.svelte";

  // macOS conserva sus botones nativos superpuestos.
  const mac = /Mac/.test(navigator.userAgent);
  let maximized = $state(false);

  const title = $derived(ws.active ? `${ws.active.name} - ${ws.vaultName}` : "Nuedu");
  $effect(() => {
    void getCurrentWindow().setTitle(title);
  });
  // El borde de la ventana (en el CSS de la página) sobra en macOS y maximizada.
  $effect(() => {
    document.documentElement.toggleAttribute("data-noframe", mac || maximized);
  });

  onMount(() => {
    const win = getCurrentWindow();
    const sync = () => win.isMaximized().then((m) => (maximized = m));
    void sync();
    const off = win.onResized(() => void sync());
    return () => void off.then((f) => f());
  });
</script>

<header class="titlebar" class:mac data-tauri-drag-region>
  <MenuBar />
  <span class="name" data-tauri-drag-region>{title}</span>
  {#if !mac}
    <div class="window">
      <button title={t("Minimizar")} aria-label={t("Minimizar")} onclick={() => getCurrentWindow().minimize()}><Icon name="minus" size={15} /></button>
      <button title={maximized ? t("Restaurar") : t("Maximizar")} aria-label={maximized ? t("Restaurar") : t("Maximizar")} onclick={() => getCurrentWindow().toggleMaximize()}><Icon name={maximized ? "restore" : "maximize"} size={14} /></button>
      <button class="close" title={t("Cerrar")} aria-label={t("Cerrar ventana")} onclick={() => getCurrentWindow().close()}><Icon name="x" size={15} /></button>
    </div>
  {/if}
</header>

<style>
  .titlebar { display: flex; align-items: stretch; min-width: 0; background: var(--side); border-bottom: 1px solid var(--border); -webkit-user-select: none; user-select: none; }
  .titlebar.mac { padding-left: 78px; }
  .name { flex: 1; min-width: 0; align-self: center; text-align: center; padding: 0 8px; font-size: 12px; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .window { display: flex; flex-shrink: 0; }
  .window button { width: 46px; display: grid; place-items: center; padding: 0; background: none; border: 0; cursor: default; }
  .window button:hover { background: var(--hover); color: var(--strong); }
  .window button.close:hover { background: var(--danger); color: var(--on-accent); }
  /* El título se oculta pero sigue ocupando hueco: por ahí se arrastra la ventana. */
  @media (max-width: 700px) { .name { visibility: hidden; padding: 0; } }
</style>
