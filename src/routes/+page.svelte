<script lang="ts">
  import { onMount, tick } from "svelte";
  import { getCurrentWindow } from "@tauri-apps/api/window";
  import { getCurrentWebview } from "@tauri-apps/api/webview";
  import { listen } from "@tauri-apps/api/event";
  import Editor from "$lib/Editor.svelte";
  import FileTree from "$lib/FileTree.svelte";
  import SubjectTree from "$lib/SubjectTree.svelte";
  import VaultPanel from "$lib/VaultPanel.svelte";
  import Tabs from "$lib/Tabs.svelte";
  import SubjectHome from "$lib/SubjectHome.svelte";
  import NoteProperties from "$lib/NoteProperties.svelte";
  import PromptModal from "$lib/PromptModal.svelte";
  import FolderPicker from "$lib/FolderPicker.svelte";
  import EmojiPicker from "$lib/EmojiPicker.svelte";
  import ContextMenu from "$lib/ContextMenu.svelte";
  import SetupWizard from "$lib/SetupWizard.svelte";
  import Icon, { type IconName } from "$lib/Icon.svelte";
  import { contextmenu, exportMenu, newMenu, popup, rootMenu } from "$lib/menu";
  import { ws } from "$lib/workspace.svelte";
  import MindMap from "$lib/MindMap.svelte";
  import TabView from "$lib/TabView.svelte";
  import CaptureModal from "$lib/CaptureModal.svelte";
  import PaperModal from "$lib/PaperModal.svelte";
  import StatusExtras from "$lib/StatusExtras.svelte";
  import * as escritorio from "$lib/features/escritorio";
  import * as plugins from "$lib/features/plugins";
  import { openSearchPanel } from "@codemirror/search";
  import { t } from "$lib/i18n.svelte";

  type Mode = "subjects" | "files" | "search" | "favorites" | "tags";

  let dragging = false;
  let innerWidth = $state(1200);
  const compact = $derived(innerWidth < 820);
  let mode = $state<Mode>("subjects");
  let showSetup = $state(false);

  const views = $derived(([
    { id: "subjects", icon: "book", label: t("Asignaturas"), on: ws.has("asignaturas") },
    { id: "files", icon: "files", label: t("Archivos"), on: true },
    { id: "search", icon: "search", label: t("Buscar"), on: true },
    { id: "favorites", icon: "star", label: t("Favoritos"), on: ws.has("favoritos") },
    { id: "tags", icon: "tag", label: t("Etiquetas"), on: ws.has("etiquetas") },
  ] satisfies { id: Mode; icon: IconName; label: string; on: boolean }[]).filter((v) => v.on));
  // Una vista desactivada en Ajustes cae en Archivos.
  const sideMode = $derived<Mode>(views.some((v) => v.id === mode) ? mode : "files");

  let showProps = $state(true);
  let propsWidth = $state(280);
  let draggingR = false;

  function startDragR(e: PointerEvent) {
    draggingR = true;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }
  function onDragR(e: PointerEvent) {
    if (!draggingR) return;
    const body = (e.currentTarget as HTMLElement).parentElement!;
    propsWidth = Math.min(480, Math.max(220, body.getBoundingClientRect().right - 6 - e.clientX));
  }
  const endDragR = () => (draggingR = false);

  const crumbs = $derived(
    ws.active?.kind === "note" && ws.vaultRoot
      ? ws.active.path.slice(ws.vaultRoot.length + 1).replace(/\.md$/, "").split("/")
      : []
  );

  // Contar palabras recorre la nota entera: fuera del tecleo.
  let words = $state(0);
  $effect(() => {
    const text = ws.active?.kind === "note" ? ws.active.content : "";
    const timer = setTimeout(() => (words = text.match(/\S+/g)?.length ?? 0), 400);
    return () => clearTimeout(timer);
  });

  // Ajustes de la bóveda -> variables CSS de la nota
  $effect(() => {
    const c = ws.config;
    const style = document.documentElement.style;
    style.setProperty("--note-font", c?.fuente === "serif" ? "'Source Serif 4 Variable', Georgia, serif" : "'Inter Variable'");
    style.setProperty("--note-opsz", c?.fuente === "serif" ? "normal" : "'opsz' 32");
    style.setProperty("--note-size", `${c?.tamano ?? 15}px`);
    style.setProperty("--note-width", `${c?.ancho ?? 780}px`);
  });

  /** Confirma lo que se esté editando (celda de tabla, campo de ficha) disparando su blur/change. */
  async function commitEdits() {
    (document.activeElement as HTMLElement | null)?.blur();
    await tick();
    await new Promise((r) => setTimeout(r));
  }

  onMount(() => {
    ws.init();
    escritorio.init();
    plugins.init();
    const offs: (() => void)[] = [];
    getCurrentWindow().onCloseRequested(async (event) => {
      await commitEdits();
      if (await ws.flush()) return;
      // Sin guardar: solo se cierra si el usuario acepta perderlo.
      if (!(await ws.confirm(t("{estado}. ¿Cerrar y perder los cambios?", { estado: ws.status }), t("Cerrar sin guardar")))) event.preventDefault();
    }).then((f) => offs.push(f));
    listen<string[]>("vault-changed", (e) => ws.onFsChange(e.payload)).then((f) => offs.push(f));
    getCurrentWebview().onDragDropEvent((e) => ws.onNativeDrop(e.payload)).then((f) => offs.push(f));
    return () => offs.forEach((f) => f());
  });

  $effect(() => {
    ws.compact = compact;
    ws.showSide = !compact;
    showProps = !compact;
  });

  $effect(() => {
    if (ws.active?.kind === "note") ws.lastNoteId = ws.active.id;
  });

  $effect(() => {
    ws.persistSoon(ws.session());
  });

  function startDrag(e: PointerEvent) {
    dragging = true;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }
  function onDrag(e: PointerEvent) {
    if (dragging) ws.sideWidth = Math.min(520, Math.max(180, e.clientX - 51));
  }
  const endDrag = () => (dragging = false);

  function choose(id: Mode) {
    if (ws.showSide && sideMode === id) ws.showSide = false;
    else {
      mode = id;
      ws.showSide = true;
    }
  }

  async function onkey(e: KeyboardEvent) {
    if (e.defaultPrevented || !(e.ctrlKey || e.metaKey)) return;
    const k = e.key.toLowerCase();
    if (k === "s") { e.preventDefault(); await commitEdits(); if (ws.activeId !== null) ws.saveNow(ws.activeId); }
    else if (k === "w") { e.preventDefault(); const id = ws.activeId; await commitEdits(); if (id !== null) ws.close(id); }
    // En teclado español la tecla "\" es la de "º" (Backquote).
    else if (k === "\\" || e.code === "Backslash" || e.code === "Backquote") { e.preventDefault(); ws.showSide = !ws.showSide; }
    else if (k === "b" && e.altKey) { e.preventDefault(); showProps = !showProps; }
    else if (k === "o") { e.preventDefault(); ws.openVault(); }
    else if (k === "m" && ws.has("esquema")) { e.preventDefault(); if (ws.active?.kind === "note") ws.showMap = !ws.showMap; }
    else if (k === "f" || k === "h") {
      if (!ws.showMap && ws.active?.kind === "note" && ws.view) {
        e.preventDefault();
        openSearchPanel(ws.view);
      }
    }
    else if (e.key === "Tab") { e.preventDefault(); await commitEdits(); ws.cycle(e.shiftKey ? -1 : 1); }
  }

  function hideNativeMenu(e: MouseEvent) {
    if (!(e.target as HTMLElement).closest("input,textarea")) e.preventDefault();
  }
</script>

<!-- Al perder el foco se guarda: no toda salida pasa por cerrar la ventana. -->
<svelte:window bind:innerWidth onkeydown={onkey} oncontextmenu={hideNativeMenu} onblur={() => ws.flush()} />

<div class="app">
  <div class="body">
    <nav class="activity" aria-label={t("Vistas")}>
      {#each views as v (v.id)}
        <button class="act" class:on={ws.showSide && sideMode === v.id} title={v.label} aria-label={v.label} aria-pressed={ws.showSide && sideMode === v.id} disabled={!ws.vaultRoot} onclick={() => choose(v.id)}>
          <Icon name={v.icon} size={21} />
        </button>
      {/each}
      <span class="spacer"></span>
      <button class="act" title={t("Ajustes")} aria-label={t("Ajustes")} disabled={!ws.vaultRoot} onclick={() => (showSetup = true)}>
        <Icon name="settings" size={21} />
      </button>
    </nav>

    {#if ws.showSide && ws.vaultRoot}
      <aside class="pane side" class:overlay={compact} style:width="{ws.sideWidth}px">
        <header class="sidehead">
          <span class="title" title={ws.vaultRoot}>{views.find((v) => v.id === sideMode)?.label}</span>
          {#if sideMode === "subjects" || sideMode === "files"}
            <button class="btn new" onclick={(e) => popup(e, newMenu())}><Icon name="plus" size={14} />{t("Nuevo")}</button>
          {/if}
          <button class="icon-btn" title={t("Abrir otra carpeta (Ctrl+O)")} aria-label={t("Abrir otra carpeta")} onclick={() => ws.openVault()}><Icon name="open" size={16} /></button>
        </header>
        {#if sideMode === "subjects" || sideMode === "files"}
          <div
            class="tree"
            class:drop={ws.dropTarget !== null && ws.dropTarget === ws.vaultRoot}
            data-dropdir={ws.vaultRoot}
            use:contextmenu={rootMenu}
          >
            {#if sideMode === "subjects"}<SubjectTree />{:else}<FileTree nodes={ws.tree} />{/if}
          </div>
        {:else}
          <VaultPanel mode={sideMode} />
        {/if}
      </aside>
      {#if compact}
        <button class="scrim" aria-label={t("Cerrar barra lateral")} onclick={() => (ws.showSide = false)}></button>
      {:else}
        <button
          class="resizer"
          aria-label={t("Redimensionar barra lateral")}
          onpointerdown={startDrag}
          onpointermove={onDrag}
          onpointerup={endDrag}
          onkeydown={(e) => {
            if (e.key === "ArrowLeft") ws.sideWidth = Math.max(180, ws.sideWidth - 16);
            if (e.key === "ArrowRight") ws.sideWidth = Math.min(520, ws.sideWidth + 16);
          }}
        ></button>
      {/if}
    {/if}

    <section class="pane main">
      {#if ws.tabs.length}
        <Tabs />
      {/if}
      {#if ws.active?.kind === "note"}
        <div class="crumbs">
          <span class="path">{crumbs.join("  ›  ")}</span>
          {#if ws.has("esquema")}
            <button class="icon-btn" class:on={ws.showMap} title={t("Esquema de la nota (Ctrl+M)")} aria-label={t("Esquema de la nota")} aria-pressed={ws.showMap} onclick={() => (ws.showMap = !ws.showMap)}><Icon name="map" size={16} /></button>
          {/if}
          <button class="icon-btn" title={t("Exportar nota")} aria-label={t("Exportar nota")} onclick={(e) => popup(e, exportMenu(ws.active!.path))}><Icon name="download" size={16} /></button>
          <button class="icon-btn" class:on={showProps} title={t("Propiedades (Ctrl+Alt+B)")} aria-label={t("Propiedades")} aria-pressed={showProps} onclick={() => (showProps = !showProps)}><Icon name="panel" size={16} /></button>
        </div>
      {/if}
      <div class="editor">
        {#if ws.active?.kind === "home"}
          {#key ws.active.id}<SubjectHome id={ws.active.path.slice("asignatura:".length)} />{/key}
        {:else if ws.active?.kind === "note"}
          <div class="note">
            <div class="cm"><Editor id={ws.active.id} doc={ws.active.content} /></div>
          </div>
          {#if ws.showMap && ws.has("esquema")}<MindMap />{/if}
        {:else if ws.active}
          {#key ws.active.id}<TabView tab={ws.active} />{/key}
        {:else}
          <div class="empty">
            <h2>Nuedu</h2>
            <p>{ws.vaultRoot ? t("Elige una nota o crea una nueva.") : t("Abre la carpeta donde guardas tus apuntes.")}</p>
            <div class="start">
              {#if ws.vaultRoot}
                <button class="btn primary" onclick={() => ws.newNote()}><Icon name="note" size={16} />{t("Nueva nota")}</button>
                {#if ws.has("asignaturas")}<button class="btn" onclick={() => ws.newSubject()}><Icon name="book" size={16} />{t("Nueva asignatura")}</button>{/if}
              {:else}
                <button class="btn primary" onclick={() => ws.openVault()}><Icon name="open" size={16} />{t("Abrir carpeta")}</button>
              {/if}
            </div>
            <StatusExtras empty />
            <small>{t("Ctrl+O abrir · Ctrl+\\ barra lateral · Ctrl+S guardar · Ctrl+W cerrar pestaña")}</small>
          </div>
        {/if}
      </div>
      {#if ws.nativeOver}
        <div class="veil">{t("Suelta aquí para importar PDF, Markdown o imágenes")}</div>
      {/if}
    </section>
    {#if showProps && ws.active?.kind === "note"}
      {#if !compact}
        <button
          class="resizer"
          aria-label={t("Redimensionar panel de propiedades")}
          onpointerdown={startDragR}
          onpointermove={onDragR}
          onpointerup={endDragR}
        ></button>
      {/if}
      <aside class="pane rightpane" class:overlay={compact} style:width="{propsWidth}px">
        <NoteProperties />
      </aside>
    {/if}
  </div>

  <footer class="status">
    <button class="chip" title={t("Abrir otra carpeta (Ctrl+O)")} onclick={() => ws.openVault()}><Icon name="open" size={13} />{ws.vaultRoot ? ws.vaultName : t("Sin carpeta")}</button>
    <span class="msg" role="status">{ws.status}</span>
    <span class="spacer"></span>
    <StatusExtras />
    {#if ws.active?.kind === "note"}<span>{t("{n} palabras", { n: words })}</span>{/if}
  </footer>

  {#if ws.drag}
    <div class="ghost" style:left="{ws.drag.x + 14}px" style:top="{ws.drag.y + 14}px">{ws.drag.label}</div>
  {/if}

  <SetupWizard open={showSetup || ws.needsSetup} onclose={() => (showSetup = false)} />
  <PromptModal />
  <CaptureModal />
  <PaperModal />
  <FolderPicker />
  <EmojiPicker />
  <ContextMenu />
</div>

<style>
  .app { display: grid; grid-template-rows: 1fr 26px; height: 100vh; min-width: 0; }
  .body { display: flex; min-height: 0; min-width: 0; padding: 6px 6px 0 0; position: relative; overflow: hidden; }
  .activity { width: 48px; display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 4px 0 6px; flex-shrink: 0; }
  .act { width: 40px; height: 40px; background: none; border: 0; color: var(--muted); cursor: pointer; border-radius: 8px; display: grid; place-items: center; }
  .act:hover:not(:disabled) { color: var(--strong); background: var(--hover); }
  .act.on { color: var(--strong); background: var(--hover); box-shadow: inset 2px 0 0 var(--accent); }
  .act:disabled { opacity: .35; cursor: default; }
  .activity .spacer { flex: 1; }
  .pane { background: var(--pane); border: 1px solid var(--border); border-radius: 10px; overflow: hidden; display: flex; flex-direction: column; min-width: 0; position: relative; }
  .side { background: var(--side); flex: 0 1 auto; max-width: 45%; min-width: 160px; }
  .side.overlay { position: absolute; left: 48px; top: 6px; bottom: 0; z-index: 40; max-width: calc(100% - 60px); min-width: 0; box-shadow: 0 10px 40px var(--shadow); }
  .scrim { position: absolute; top: 0; right: 0; bottom: 0; left: 48px; z-index: 30; background: rgba(0, 0, 0, .35); border: 0; padding: 0; cursor: default; }
  .main { flex: 1 1 0; min-width: 0; }
  .sidehead { display: flex; align-items: center; gap: 6px; padding: 8px 8px 8px 14px; flex-shrink: 0; }
  .title { flex: 1; min-width: 0; font-size: 13px; font-weight: 600; color: var(--strong); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .new { min-height: 26px; padding: 2px 9px; font-size: 12px; }
  .tree { flex: 1; overflow: auto; padding-bottom: 12px; }
  .tree.drop { background: rgba(0, 120, 212, .15); outline: 1px dashed var(--accent); outline-offset: -2px; }
  .resizer { width: 6px; padding: 0; border: 0; background: transparent; cursor: col-resize; flex-shrink: 0; }
  .resizer:hover, .resizer:focus-visible { background: var(--accent); opacity: .5; }
  .crumbs { display: flex; align-items: center; gap: 2px; padding: 3px 8px 3px 16px; font-size: 12px; color: var(--muted); border-bottom: 1px solid var(--border); flex-shrink: 0; }
  .path { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .editor { flex: 1; min-height: 0; min-width: 0; overflow: hidden; position: relative; }  
  .note { height: 100%; min-width: 0; display: flex; flex-direction: column; }
  .cm { position: relative; flex: 1; min-height: 0; min-width: 0; }
  .cm > :global(.host) { position: absolute; inset: 0; height: auto; }  .rightpane { background: var(--side); flex: 0 0 auto; min-width: 200px; max-width: 45%; }
  .rightpane.overlay { position: absolute; right: 6px; top: 6px; bottom: 0; z-index: 40; max-width: calc(100% - 60px); min-width: 0; box-shadow: 0 10px 40px var(--shadow); }
  .empty { height: 100%; display: grid; place-content: center; text-align: center; color: var(--muted); padding: 0 16px; }
  .empty h2 { color: var(--strong); margin: 0; font-weight: 650; font-size: 30px; }
  .start { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; margin: 4px 0 24px; }
  .empty small { font-size: 11px; }
  .veil { position: absolute; inset: 0; display: grid; place-content: center; background: rgba(0, 120, 212, .12); border: 2px dashed var(--accent); border-radius: 10px; color: var(--strong); font-size: 15px; pointer-events: none; }
  .ghost { position: fixed; z-index: 2000; pointer-events: none; background: var(--accent); color: var(--on-accent); padding: 3px 10px; border-radius: 6px; font-size: 12px; box-shadow: 0 4px 14px var(--shadow); }
  .status { display: flex; align-items: center; gap: 14px; padding: 0 12px 0 0; min-width: 0; font-size: 12px; color: var(--muted); border-top: 1px solid var(--border); background: var(--side); white-space: nowrap; overflow: hidden; }
  .msg { overflow: hidden; text-overflow: ellipsis; min-width: 0; }
  .chip { background: var(--accent); color: var(--on-accent); height: 100%; border: 0; font-size: 12px; cursor: pointer; display: flex; align-items: center; gap: 6px; padding: 0 12px; flex-shrink: 0; }
  .spacer { flex: 1; }
</style>