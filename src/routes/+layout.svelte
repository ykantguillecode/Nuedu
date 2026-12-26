<script lang="ts">
  import "@fontsource-variable/inter/opsz.css";
  import "@fontsource-variable/inter/opsz-italic.css";
  import "@fontsource-variable/source-serif-4";
  import "@fontsource-variable/source-serif-4/wght-italic.css";
  import "../app.css";
  import { getCurrentWindow } from "@tauri-apps/api/window";
  import { i18n } from "$lib/i18n.svelte";
  import { isDark, theme } from "$lib/theme.svelte";

  let { children } = $props();

  $effect(() => {
    document.documentElement.lang = i18n.lang;
    document.documentElement.dataset.theme = isDark() ? "dark" : "light";
  });
  // La barra de título nativa acompaña; null = la del sistema.
  $effect(() => {
    const pref = theme.pref === "system" ? null : theme.pref;
    try { getCurrentWindow().setTheme(pref).catch(() => {}); } catch { /* fuera de Tauri */ }
  });
</script>

{@render children()}