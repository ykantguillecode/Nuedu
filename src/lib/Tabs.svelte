<script lang="ts">
  import { ws, type TabKind } from "./workspace.svelte";
  import { contextmenu, tabMenu } from "./menu";
  import { wheelx } from "./actions";
  import EditorToolbar from "./EditorToolbar.svelte";
  import Icon, { type IconName } from "./Icon.svelte";
  import { t } from "./i18n.svelte";

  const KIND_ICON: Record<Exclude<TabKind, "note">, IconName> = { home: "book", file: "file", repaso: "star", examen: "tasks", plugin: "code" };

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
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    strip?.scrollBy({ left: dir * 220, behavior: still ? "auto" : "smooth" });
  }

  function tabkeys(e: KeyboardEvent, i: number) {
    if (e.ctrlKey || e.metaKey || e.altKey || e.target !== e.currentTarget) return;
    const n = ws.tabs.length;
    const to = { ArrowLeft: (i - 1 + n) % n, ArrowRight: (i + 1) % n, Home: 0, End: n - 1 }[e.key];
    if (to !== undefined) {
      ws.activeId = ws.tabs[to].id;
      strip?.querySelectorAll<HTMLElement>(".tab")[to]?.focus();
    } else if (e.key === "Enter" || e.key === " ") ws.activeId = ws.tabs[i].id;
    else if (e.key === "Delete") void ws.close(ws.tabs[i].id).then(() => strip?.querySelector<HTMLElement>(".tab.active")?.focus());
    else return;
    e.preventDefault();
  }

  function reveal() {
    strip?.querySelector<HTMLElement>(".tab.active")?.scrollIntoView({ inline: "nearest", block: "nearest" });
    update();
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
    // La barra de formato aparece después y estrecha la tira: la activa no debe quedar cortada.
    const ro = new ResizeObserver(reveal);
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
    queueMicrotask(reveal);
  });
</script>

<svelte:window onkeydown={onkeydown} />

<div class="bar">
  {#if canLeft}
    <button class="arrow" aria-label={t("Pestañas anteriores")} onclick={() => scrollDir(-1)}><Icon name="left" size={14} /></button>
  {/if}

  <div class="tabs" role="tablist" use:wheelx bind:this={strip} onscroll={update}>
    {#each ws.tabs as tab, i (tab.id)}
      <div
        class="tab {marker(i, tab.id)}"
        class:active={tab.id === ws.activeId}
        class:dragging={tab.id === dragId}
        role="tab"
        tabindex={tab.id === ws.activeId ? 0 : -1}
        aria-label={tab.name}
        aria-selected={tab.id === ws.activeId}
        use:contextmenu={() => tabMenu(tab)}
        onpointerdown={(e) => down(e, tab.id)}
        onpointermove={move}
        onpointerup={up}
        onpointercancel={() => finish(false)}
        onclick={() => { if (!suppressClick) ws.activeId = tab.id; }}
        onkeydown={(e) => tabkeys(e, i)}
        onauxclick={(e) => { if (e.button === 1) ws.close(tab.id); }}
      >
        {#if ws.iconOf(tab)}<span class="ico">{ws.iconOf(tab)}</span>{:else if tab.kind !== "note"}<Icon name={KIND_ICON[tab.kind]} size={14} />{/if}
        <span class="label">{tab.name}</span>
        <button class="x" tabindex="-1" title={t("Cerrar (Ctrl+W)")} aria-label={t("Cerrar {nombre}", { nombre: tab.name })} onclick={(e) => { e.stopPropagation(); ws.close(tab.id); }}>
          <Icon name={tab.dirty ? "dot" : "x"} size={13} />
        </button>
      </div>
    {/each}
  </div>

  {#if canRight}
    <button class="arrow" aria-label={t("Pestañas siguientes")} onclick={() => scrollDir(1)}><Icon name="right" size={14} /></button>
  {/if}

  {#if ws.active?.kind === "note"}<EditorToolbar />{/if}
</div>

<style>
  .bar { display: flex; height: 36px; background: var(--side); border-bottom: 1px solid var(--border); flex-shrink: 0; min-width: 0; }
  .tabs { display: flex; flex: 1; min-width: 0; overflow-x: auto; scrollbar-width: none; }
  .tabs::-webkit-scrollbar { display: none; }
  .tab { display: flex; align-items: center; gap: 6px; padding: 0 10px 0 14px; font-size: 13px; color: var(--muted); border-right: 1px solid var(--border); border-top: 2px solid transparent; cursor: pointer; white-space: nowrap; flex-shrink: 0; -webkit-user-select: none; user-select: none; }
  .tab * { -webkit-user-select: none; user-select: none; }
  .tab:hover { color: var(--text); }
  .tab.active { background: var(--pane); color: var(--strong); border-top-color: var(--accent); }
  .tab.dragging { opacity: .5; }
  .tab.before { box-shadow: inset 2px 0 0 var(--accent); }
  .tab.after { box-shadow: inset -2px 0 0 var(--accent); }
  .x { display: grid; place-items: center; padding: 0; background: none; border: 0; color: inherit; width: 24px; height: 24px; border-radius: 4px; cursor: pointer; }
  .x:hover { background: var(--raised-hover); }

  .arrow { flex: none; width: 24px; display: grid; place-items: center; padding: 0; background: transparent; border: 0; color: var(--muted); cursor: pointer; }
  .arrow:hover { background: var(--hover); color: var(--text); }

</style>