<script lang="ts">
  import { ws } from "./workspace.svelte";
  import { contextmenu, tabMenu } from "./menu";
  import { wheelx } from "./actions";

  let strip = $state<HTMLDivElement>();
  let canLeft = $state(false);
  let canRight = $state(false);

  // Reordenar pestañas
  let pending: { id: number; x: number; pointerId: number } | null = null;
  let dragId = $state<number | null>(null);
  let dropIndex = $state<number | null>(null);
  let suppressClick = false;
  let scrollTimer: ReturnType<typeof setInterval> | null = null;
  let lastX = 0;

  function update() {
    if (!strip) return;
    canLeft = strip.scrollLeft > 1;
    canRight = strip.scrollLeft + strip.clientWidth < strip.scrollWidth - 1;
  }

  function scrollDir(dir: number) {
    strip?.scrollBy({ left: dir * 220, behavior: "smooth" });
  }

  function down(e: PointerEvent, id: number) {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest(".x")) return;
    pending = { id, x: e.clientX, pointerId: e.pointerId };
  }

  function indexAt(x: number): number {
    const els = [...(strip?.querySelectorAll<HTMLElement>(".tab") ?? [])];
    const i = els.findIndex((el) => {
      const r = el.getBoundingClientRect();
      return x < r.left + r.width / 2;
    });
    return i === -1 ? els.length : i;
  }

  function startAutoScroll() {
    if (scrollTimer) return;
    scrollTimer = setInterval(() => {
      if (!strip || dragId === null) return;
      const r = strip.getBoundingClientRect();
      if (lastX < r.left + 40) strip.scrollLeft -= 14;
      else if (lastX > r.right - 40) strip.scrollLeft += 14;
      dropIndex = indexAt(lastX);
    }, 16);
  }

  function stopAutoScroll() {
    if (scrollTimer) clearInterval(scrollTimer);
    scrollTimer = null;
  }

  function move(e: PointerEvent) {
    if (!pending) return;
    lastX = e.clientX;
    if (dragId === null) {
      if (Math.abs(e.clientX - pending.x) < 6) return;
      dragId = pending.id;
      (e.currentTarget as HTMLElement).setPointerCapture(pending.pointerId);
      startAutoScroll();
      window.getSelection()?.removeAllRanges();
      document.body.style.setProperty("-webkit-user-select", "none");
      document.body.style.userSelect = "none";
      document.body.style.cursor = "grabbing";
    }
    dropIndex = indexAt(e.clientX);
  }

  function finish(apply: boolean) {
    stopAutoScroll();
    document.body.style.removeProperty("-webkit-user-select");
    document.body.style.userSelect = "";
    document.body.style.cursor = "";
    if (apply && dragId !== null && dropIndex !== null) {
      const from = ws.tabs.findIndex((t) => t.id === dragId);
      let to = dropIndex;
      if (from !== -1) {
        if (from < to) to--;
        if (to !== from) {
          const [tab] = ws.tabs.splice(from, 1);
          ws.tabs.splice(to, 0, tab);
        }
      }
    }
    if (dragId !== null) {
      suppressClick = true;
      setTimeout(() => (suppressClick = false), 0);
    }
    dragId = null;
    dropIndex = null;
    pending = null;
  }

  function up() {
    finish(true);
  }

  function onkeydown(e: KeyboardEvent) {
    if (e.key === "Escape" && dragId !== null) finish(false);
  }

  function marker(i: number, id: number): "before" | "after" | "" {
    if (dragId === null || dropIndex === null) return "";
    const from = ws.tabs.findIndex((t) => t.id === dragId);
    if (dropIndex === from || dropIndex === from + 1) return "";
    if (dropIndex === i) return "before";
    if (dropIndex === ws.tabs.length && i === ws.tabs.length - 1) return "after";
    return "";
  }

  $effect(() => {
    if (!strip) return;
    const ro = new ResizeObserver(update);
    ro.observe(strip);
    const mo = new MutationObserver(update);
    mo.observe(strip, { childList: true });
    update();
    return () => {
      ro.disconnect();
      mo.disconnect();
      stopAutoScroll();
    };
  });

  $effect(() => {
    const id = ws.activeId;
    if (!strip || id === null) return;
    queueMicrotask(() => {
      strip?.querySelector<HTMLElement>(".tab.active")
        ?.scrollIntoView({ inline: "nearest", block: "nearest" });
      update();
    });
  });
</script>

<svelte:window onkeydown={onkeydown} />

<div class="bar">
  {#if canLeft}
    <button class="arrow" aria-label="Pestañas anteriores" onclick={() => scrollDir(-1)}>‹</button>
  {/if}

  <div class="tabs" role="tablist" use:wheelx bind:this={strip} onscroll={update}>
    {#each ws.tabs as t, i (t.id)}
      <div
        class="tab {marker(i, t.id)}"
        class:active={t.id === ws.activeId}
        class:dragging={t.id === dragId}
        role="tab"
        tabindex="0"
        aria-selected={t.id === ws.activeId}
        use:contextmenu={() => tabMenu(t)}
        onpointerdown={(e) => down(e, t.id)}
        onpointermove={move}
        onpointerup={up}
        onpointercancel={() => finish(false)}
        onclick={() => { if (!suppressClick) ws.activeId = t.id; }}
        onkeydown={(e) => { if (e.key === "Enter") ws.activeId = t.id; }}
        onauxclick={(e) => { if (e.button === 1) ws.close(t.id); }}
      >
        {#if ws.iconOf(t)}<span class="ico">{ws.iconOf(t)}</span>{/if}
        <span class="label">{t.name}</span>
        <button class="x" title="Cerrar (Ctrl+W)" onclick={(e) => { e.stopPropagation(); ws.close(t.id); }}>
          {t.dirty ? "●" : "×"}
        </button>
      </div>
    {/each}
  </div>

  {#if canRight}
    <button class="arrow" aria-label="Pestañas siguientes" onclick={() => scrollDir(1)}>›</button>
  {/if}

  <div class="actions">
    <button title="Insertar emoji" aria-label="Insertar emoji" disabled={ws.active?.kind !== "note"} onclick={() => ws.insertEmoji()}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">
        <circle cx="12" cy="12" r="9" /><path d="M8 14s1.5 2 4 2 4-2 4-2" /><path d="M9 9h.01M15 9h.01" />
      </svg>
    </button>
    <button title="Insertar tabla" aria-label="Insertar tabla" disabled={ws.active?.kind !== "note"} onclick={() => ws.insertTable()}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">
        <rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 10h18M3 15h18M9 4v16M15 4v16" />
      </svg>
    </button>
  </div>
</div>

<style>
  .bar { display: flex; height: 35px; background: var(--side); border-bottom: 1px solid var(--border); flex-shrink: 0; min-width: 0; }
  .tabs { display: flex; flex: 1; min-width: 0; overflow-x: auto; scrollbar-width: none; }
  .tabs::-webkit-scrollbar { display: none; }
  .tab { display: flex; align-items: center; gap: 6px; padding: 0 10px 0 14px; font-size: 13px; color: var(--muted); border-right: 1px solid var(--border); border-top: 2px solid transparent; cursor: pointer; white-space: nowrap; flex-shrink: 0; -webkit-user-select: none; user-select: none; }
  .tab * { -webkit-user-select: none; user-select: none; }
  .tab:hover { color: var(--text); }
  .tab.active { background: var(--pane); color: #fff; border-top-color: var(--accent); }
  .tab.dragging { opacity: .5; }
  .tab.before { box-shadow: inset 2px 0 0 var(--accent); }
  .tab.after { box-shadow: inset -2px 0 0 var(--accent); }
  .x { background: none; border: 0; color: inherit; width: 18px; height: 18px; border-radius: 4px; cursor: pointer; line-height: 1; }
  .x:hover { background: #3a3d41; }

  .arrow { flex: none; width: 24px; display: grid; place-items: center; background: transparent; border: 0; border-radius: 0; color: var(--muted); font-size: 18px; line-height: 1; cursor: pointer; }
  .arrow:hover { background: #2a2d2e; color: var(--text); }

  .actions { display: flex; align-items: center; padding: 0 6px; flex-shrink: 0; }
  .actions button { background: none; border: 0; color: var(--muted); cursor: pointer; padding: 4px; border-radius: 6px; display: grid; place-items: center; }
  .actions button:hover:not(:disabled) { color: #fff; background: #3a3d41; }
  .actions button:disabled { opacity: .35; cursor: default; }
</style>