<script lang="ts">
  import { onMount } from "svelte";
  import { getCurrentWindow } from "@tauri-apps/api/window";
  import { getCurrentWebview } from "@tauri-apps/api/webview";
  import { listen } from "@tauri-apps/api/event";
  import Editor from "$lib/Editor.svelte";
  import FileTree from "$lib/FileTree.svelte";
  import VaultPanel from "$lib/VaultPanel.svelte";
  import Tabs from "$lib/Tabs.svelte";
  import SubjectHome from "$lib/SubjectHome.svelte";
  import NoteProperties from "$lib/NoteProperties.svelte";
  import PromptModal from "$lib/PromptModal.svelte";
  import FolderPicker from "$lib/FolderPicker.svelte";
  import EmojiPicker from "$lib/EmojiPicker.svelte";
  import ContextMenu from "$lib/ContextMenu.svelte";
  import { contextmenu, rootMenu } from "$lib/menu";
  import { ws } from "$lib/workspace.svelte";
  import MindMap from "$lib/MindMap.svelte";
  import { openSearchPanel } from "@codemirror/search";

  let dragging = false;
  let innerWidth = $state(1200);
  const compact = $derived(innerWidth < 820);
  let sideMode = $state<"explorer" | "search" | "favorites" | "tags">("explorer");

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
    ws.active && ws.vaultRoot
      ? ws.active.path.slice(ws.vaultRoot.length + 1).replace(/\.md$/, "").split("/")
      : []
  );
  const words = $derived(
    ws.active?.kind === "note" ? (ws.active.content.trim().match(/\S+/g)?.length ?? 0) : 0
  );

  onMount(() => {
    ws.init();
    const offs: (() => void)[] = [];
    getCurrentWindow().onCloseRequested(async () => { await ws.flush(); }).then((f) => offs.push(f));
    listen<string[]>("vault-changed", (e) => ws.onFsChange(e.payload)).then((f) => offs.push(f));
    getCurrentWebview().onDragDropEvent((e) => ws.onNativeDrop(e.payload)).then((f) => offs.push(f));
    return () => offs.forEach((f) => f());
  });

  $effect(() => {
    ws.compact = compact;
    if (compact) {
      ws.showSide = false;
      showProps = false;
    } else {
      ws.showSide = true;
      showProps = true;
    }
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

  function onkey(e: KeyboardEvent) {
    if (e.defaultPrevented || !(e.ctrlKey || e.metaKey)) return;
    const k = e.key.toLowerCase();
    if (k === "s") { e.preventDefault(); if (ws.activeId !== null) ws.saveNow(ws.activeId); }
    else if (k === "w") { e.preventDefault(); if (ws.activeId !== null) ws.close(ws.activeId); }
    else if (k === "b") { e.preventDefault(); if (e.altKey) showProps = !showProps; else ws.showSide = !ws.showSide; }
    else if (k === "o") { e.preventDefault(); ws.openVault(); }
    else if (k === "m") { e.preventDefault(); if (ws.active?.kind === "note") ws.showMap = !ws.showMap; }
    else if (k === "f" || k === "h") {
      if (!e.defaultPrevented && !ws.showMap && ws.active?.kind === "note" && ws.view) {
        e.preventDefault();
        openSearchPanel(ws.view);
      }
    }
    else if (e.key === "Tab") { e.preventDefault(); ws.cycle(e.shiftKey ? -1 : 1); }
  }

  function hideNativeMenu(e: MouseEvent) {
    if (!(e.target as HTMLElement).closest("input,textarea")) e.preventDefault();
  }
</script>

<svelte:window bind:innerWidth onkeydown={onkey} oncontextmenu={hideNativeMenu} />

<div class="app">
  <div class="body">
    <nav class="activity">
      <button class:on={ws.showSide && sideMode === "explorer"} title="Explorador (Ctrl+B)" aria-label="Explorador" onclick={() => { if (ws.showSide && sideMode === "explorer") ws.showSide = false; else { sideMode = "explorer"; ws.showSide = true; } }}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">
          <path d="M6 3h8l4 4v14H6z" /><path d="M14 3v4h4" />
        </svg>
      </button>
      <button class:on={ws.showSide && sideMode === "search"} title="Buscar en la bóveda" aria-label="Buscar en la bóveda" disabled={!ws.vaultRoot} onclick={() => { sideMode = "search"; ws.showSide = true; }}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/></svg>
      </button>
      <button class:on={ws.showSide && sideMode === "favorites"} title="Favoritos" aria-label="Favoritos" disabled={!ws.vaultRoot} onclick={() => { sideMode = "favorites"; ws.showSide = true; }}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9z"/></svg>
      </button>
      <button class:on={ws.showSide && sideMode === "tags"} title="Etiquetas" aria-label="Etiquetas" disabled={!ws.vaultRoot} onclick={() => { sideMode = "tags"; ws.showSide = true; }}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M20 13 13 20 3 10V3h7z"/><circle cx="7.5" cy="7.5" r="1"/></svg>
      </button>
      <button title="Abrir carpeta (Ctrl+O)" aria-label="Abrir carpeta" onclick={() => ws.openVault()}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">
          <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
        </svg>
      </button>
      <button title="Importar PDF" aria-label="Importar PDF" disabled={!ws.vaultRoot} onclick={() => ws.importPdf()}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">
          <path d="M6 3h8l4 4v14H6z" /><path d="M14 3v4h4" /><path d="M12 11v6M9 14l3 3 3-3" />
        </svg>
      </button>
      <button class:on={ws.showMap} title="Esquema de la nota (Ctrl+M)" aria-label="Esquema de la nota" disabled={ws.active?.kind !== "note"} onclick={() => (ws.showMap = !ws.showMap)}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">
          <rect x="3" y="9.5" width="6" height="5" rx="1.5" />
          <rect x="15" y="4" width="6" height="4.5" rx="1.5" />
          <rect x="15" y="15.5" width="6" height="4.5" rx="1.5" />
          <path d="M9 12h2c2 0 2-5.75 4-5.75M9 12h2c2 0 2 5.75 4 5.75" />
        </svg>
      </button>
    </nav>

    {#if ws.showSide}
      <aside class="pane side" class:overlay={compact} style:width="{ws.sideWidth}px">
        {#if sideMode === "explorer"}
        <header>EXPLORADOR{ws.vaultRoot ? ` · ${ws.vaultName}` : ""}</header>
        <div class="toolbar">
          <button onclick={() => ws.newSubject()} disabled={!ws.vaultRoot} title="Nueva asignatura">+ Asignatura</button>
          <button onclick={() => ws.newNote()} disabled={!ws.vaultRoot} title="Nueva nota en la carpeta seleccionada">+ Nota</button>
          <button onclick={() => ws.exportActive("md")} disabled={ws.active?.kind !== "note"} title="Exportar como Markdown">Exportar .md</button>
          <button onclick={() => ws.exportActive("html")} disabled={ws.active?.kind !== "note"} title="Exportar como HTML">Exportar .html</button>
          <button onclick={() => ws.exportPdfNote()} disabled={ws.active?.kind !== "note"} title="Exportar la nota abierta como PDF">Exportar .pdf</button>
          <button onclick={() => ws.exportPdfDir()} disabled={!ws.selectedDir} title="Haz clic en una carpeta (asignatura o parcial) y exporta todas sus notas en un PDF">PDF carpeta</button>
        </div>
        {#if ws.vaultRoot}
          <div class="target">Destino: {ws.targetDir?.slice(ws.vaultRoot.length + 1) || "raíz"}</div>
        {/if}
        <div
          class="tree"
          class:drop={ws.dropTarget !== null && ws.dropTarget === ws.vaultRoot}
          data-dropdir={ws.vaultRoot ?? ""}
          use:contextmenu={rootMenu}
        >
          <FileTree nodes={ws.tree} />
        </div>
        {:else}
          <VaultPanel mode={sideMode} />
        {/if}
      </aside>
      {#if compact}
        <button class="scrim" aria-label="Cerrar explorador" onclick={() => (ws.showSide = false)}></button>
      {:else}
        <button
          class="resizer"
          aria-label="Redimensionar barra lateral"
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
        <div class="crumbs">{crumbs.join("  ›  ")}</div>
      {/if}
      <div class="editor">
        {#if ws.active?.kind === "home"}
          <SubjectHome dir={ws.active.path} />
        {:else if ws.active}
          <div class="note">
            <div class="cm"><Editor id={ws.active.id} doc={ws.active.content} /></div>
          </div>
          {#if ws.showMap}<MindMap />{/if}
        {:else}
          <div class="empty">
            <h2>Nuedu</h2>
            <p>{ws.vaultRoot ? "Elige una nota o abre el inicio de una asignatura" : "Abre una carpeta para empezar"}</p>
            <small>Ctrl+O abrir · Ctrl+B barra lateral · Ctrl+S guardar · Ctrl+W cerrar pestaña</small>
          </div>
        {/if}
      </div>
      {#if ws.nativeOver}
        <div class="veil">Suelta aquí para importar PDF o .md en la carpeta resaltada</div>
      {/if}
    </section>
    {#if showProps && ws.active?.kind === "note"}
      {#if !compact}
        <button
          class="resizer"
          aria-label="Redimensionar panel de propiedades"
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
    <span class="chip">{ws.vaultRoot ? ws.vaultName : "Sin carpeta"}</span>
    <span class="msg">{ws.status}</span>
    <span class="spacer"></span>
    {#if ws.active?.kind === "note"}<span>{words} palabras</span>{/if}
    <span>{ws.tabs.length} pestañas</span>
    {#if ws.active?.kind === "note"}
    <button class="statusbtn" class:on={showProps} onclick={() => (showProps = !showProps)} title="Propiedades (Ctrl+Alt+B)">Propiedades</button>
    {/if}
    <span>Markdown</span>
  </footer>

  {#if ws.drag}
    <div class="ghost" style:left="{ws.drag.x + 14}px" style:top="{ws.drag.y + 14}px">{ws.drag.label}</div>
  {/if}

  <PromptModal />
  <FolderPicker />
  <EmojiPicker />
  <ContextMenu />
</div>

<style>
  .app { display: grid; grid-template-rows: 1fr 26px; height: 100vh; min-width: 0; }
  .body { display: flex; min-height: 0; min-width: 0; padding: 6px 6px 0 0; position: relative; overflow: hidden; }
  .activity { width: 48px; display: flex; flex-direction: column; align-items: center; gap: 2px; padding-top: 4px; flex-shrink: 0; }
  .activity button { width: 40px; height: 40px; background: none; border: 0; color: var(--muted); cursor: pointer; border-radius: 8px; display: grid; place-items: center; }
  .activity button:hover:not(:disabled) { color: #fff; background: var(--hover); }
  .activity button.on { color: #fff; }
  .activity button:disabled { opacity: .35; cursor: default; }
  .pane { background: var(--pane); border: 1px solid var(--border); border-radius: 10px; overflow: hidden; display: flex; flex-direction: column; min-width: 0; position: relative; }
  .side { background: var(--side); flex: 0 1 auto; max-width: 45%; min-width: 160px; }
  .side.overlay { position: absolute; left: 48px; top: 6px; bottom: 0; z-index: 40; max-width: calc(100% - 60px); min-width: 0; box-shadow: 0 10px 40px rgba(0, 0, 0, .6); }
  .scrim { position: absolute; top: 0; right: 0; bottom: 0; left: 48px; z-index: 30; background: rgba(0, 0, 0, .35); border: 0; padding: 0; cursor: default; }
  .main { flex: 1 1 0; min-width: 0; }
  header { padding: 10px 14px 6px; font-size: 11px; letter-spacing: .06em; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .toolbar { display: flex; flex-wrap: wrap; gap: 4px; padding: 4px 10px 8px; border-bottom: 1px solid var(--border); }
  .toolbar button { background: #26292d; border: 1px solid var(--border); border-radius: 6px; padding: 3px 8px; font-size: 12px; cursor: pointer; }
  .toolbar button:hover:not(:disabled) { background: #33373c; }
  .toolbar button:disabled { opacity: .4; cursor: default; }
  .target { padding: 6px 14px; font-size: 11px; color: var(--muted); }
  .tree { flex: 1; overflow: auto; padding-bottom: 12px; }
  .tree.drop { background: rgba(0, 120, 212, .15); outline: 1px dashed var(--accent); outline-offset: -2px; }
  .resizer { width: 6px; padding: 0; border: 0; background: transparent; cursor: col-resize; flex-shrink: 0; }
  .resizer:hover, .resizer:focus-visible { background: var(--accent); opacity: .5; }
  .crumbs { padding: 6px 16px; font-size: 12px; color: var(--muted); border-bottom: 1px solid var(--border); flex-shrink: 0; white-space: nowrap; overflow-x: auto; scrollbar-width: none; }
  .editor { flex: 1; min-height: 0; min-width: 0; overflow: hidden; position: relative; }  
  .note { height: 100%; min-width: 0; display: flex; flex-direction: column; }
  .cm { position: relative; flex: 1; min-height: 0; min-width: 0; }
  .cm > :global(.host) { position: absolute; inset: 0; height: auto; }  .rightpane { background: var(--side); flex: 0 0 auto; min-width: 200px; max-width: 45%; }
  .rightpane.overlay { position: absolute; right: 6px; top: 6px; bottom: 0; z-index: 40; max-width: calc(100% - 60px); min-width: 0; box-shadow: 0 10px 40px rgba(0, 0, 0, .6); }
  .statusbtn { background: none; border: 0; color: inherit; font-size: inherit; cursor: pointer; height: 100%; padding: 0 8px; }
  .statusbtn:hover, .statusbtn.on { color: #fff; }
  .empty { height: 100%; display: grid; place-content: center; text-align: center; color: var(--muted); padding: 0 16px; }
  .empty h2 { color: #fff; margin: 0 0 4px; font-weight: 600; }
  .veil { position: absolute; inset: 0; display: grid; place-content: center; background: rgba(0, 120, 212, .12); border: 2px dashed var(--accent); border-radius: 10px; color: #fff; font-size: 15px; pointer-events: none; }
  .ghost { position: fixed; z-index: 2000; pointer-events: none; background: var(--accent); color: #fff; padding: 3px 10px; border-radius: 6px; font-size: 12px; box-shadow: 0 4px 14px rgba(0, 0, 0, .5); }
  .status { display: flex; align-items: center; gap: 14px; padding: 0 12px 0 0; font-size: 12px; color: var(--muted); border-top: 1px solid var(--border); background: var(--side); white-space: nowrap; overflow: hidden; }
  .msg { overflow: hidden; text-overflow: ellipsis; min-width: 0; }
  .chip { background: var(--accent); color: #fff; height: 100%; display: flex; align-items: center; padding: 0 12px; flex-shrink: 0; }
  .spacer { flex: 1; }
</style>