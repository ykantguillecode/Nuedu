<script lang="ts">
  import { ws } from "./workspace.svelte";
  import { bold, italic, bulletList, taskList } from "./editorCommands";
  import { formatItems, insertItems, popup } from "./menu";
  import Icon from "./Icon.svelte";
  import { t } from "./i18n.svelte";

  function run(command: (view: NonNullable<typeof ws.view>) => boolean) {
    if (!ws.view) return;
    command(ws.view);
  }
</script>

<div class="toolbar" role="toolbar" aria-label={t("Herramientas de edición Markdown")}>
  <button class="icon-btn" title={t("Negrita (Ctrl+B)")} aria-label={t("Negrita")} onclick={() => run(bold)}><Icon name="bold" size={16} /></button>
  <button class="icon-btn" title={t("Cursiva (Ctrl+I)")} aria-label={t("Cursiva")} onclick={() => run(italic)}><Icon name="italic" size={16} /></button>
  <button class="icon-btn" title={t("Lista con viñetas (Ctrl+Mayús+8)")} aria-label={t("Lista con viñetas")} onclick={() => run(bulletList)}><Icon name="list" size={16} /></button>
  <button class="icon-btn" title={t("Lista de tareas (Ctrl+Mayús+9)")} aria-label={t("Lista de tareas")} onclick={() => run(taskList)}><Icon name="tasks" size={16} /></button>
  <button class="icon-btn" title={t("Más herramientas Markdown")} aria-label={t("Más herramientas Markdown")} aria-haspopup="menu" onclick={(e) => popup(e, [...formatItems(ws.view), { separator: true }, ...insertItems(ws.view)])}><Icon name="more" size={16} /></button>
</div>

<style>
  .toolbar { display: flex; align-items: center; gap: 2px; padding: 0 6px; flex-shrink: 0; }
</style>
