<script lang="ts">
  import { tick, untrack } from "svelte";
  import { EditorView } from "@codemirror/view";
  import { ws } from "./workspace.svelte";
  import Icon from "./Icon.svelte";
  import Select from "./Select.svelte";
  import { t } from "./i18n.svelte";
  import {
    descendants, edge, findNodes, foldTo, layout, loadPrefs, medir, parseOutline, plegado, savePrefs,
    type Detalle, type Laid, type Laidout,
  } from "./outline";
  import { exportarSvg, insertarEsquema } from "./features/esquema";

  const PALETTE = [1, 2, 3, 4, 5, 6].map((i) => `var(--map-${i})`);
  const ROOT_COLOR = "var(--accent)";

  const tab = $derived(ws.active?.kind === "note" ? ws.active : null);

  let cw = $state(0);
  let ch = $state(0);
  let tx = $state(0);
  let ty = $state(0);
  let k = $state(1);
  let panning = $state(false);
  let selected = $state<string | null>(null);
  let collapsed = $state<Set<string>>(new Set());
  let prefs = $state(loadPrefs());
  let query = $state("");
  let hit = $state(0);
  let fontTick = $state(0);
  let map = $state<HTMLElement>();
  let search = $state<HTMLInputElement>();
  let last = { x: 0, y: 0 };
  let fitted: number | null = null;

  const model = $derived(tab ? parseOutline(tab.content, tab.name, prefs.detalle) : null);
  const laid = $derived.by<Laidout>(() => {
    fontTick;
    if (!model) return { items: [], minX: 0, maxX: 0, minY: 0, maxY: 0 };
    return layout(model, collapsed, medir);
  });
  const matches = $derived(model ? findNodes(model, query) : []);
  const found = $derived(new Set(matches.map((m) => m.key)));

  const color = (l: Laid) => (l.depth === 0 ? ROOT_COLOR : PALETTE[l.n.branch % PALETTE.length]);

  // ---------- Cámara ----------
  function fit() {
    if (cw <= 0 || ch <= 0 || !laid.items.length) return;
    const bw = Math.max(1, laid.maxX - laid.minX);
    const bh = Math.max(1, laid.maxY - laid.minY);
    const nk = Math.min(1.1, Math.max(0.25, Math.min((cw - 100) / bw, (ch - 100) / bh)));
    k = nk;
    tx = (cw - bw * nk) / 2 - laid.minX * nk;
    ty = (ch - bh * nk) / 2 - laid.minY * nk;
  }

  function zoomAt(factor: number, cx: number, cy: number) {
    const nk = Math.min(2.5, Math.max(0.2, k * factor));
    tx = cx - (cx - tx) * (nk / k);
    ty = cy - (cy - ty) * (nk / k);
    k = nk;
  }

  function wheelzoom(el: HTMLElement) {
    const h = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      zoomAt(Math.exp(-dy * 0.0015), e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener("wheel", h, { passive: false });
    return { destroy: () => el.removeEventListener("wheel", h) };
  }

  function down(e: PointerEvent) {
    if (e.button !== 0 || (e.target as HTMLElement).closest(".node,.tog,.ctrl,.sel-pop")) return;
    panning = true;
    last = { x: e.clientX, y: e.clientY };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    selected = null;
  }
  function move(e: PointerEvent) {
    if (!panning) return;
    tx += e.clientX - last.x;
    ty += e.clientY - last.y;
    last = { x: e.clientX, y: e.clientY };
  }
  const up = () => (panning = false);

  // ---------- Acciones ----------
  function fold(next: Set<string>) {
    collapsed = next;
    if (tab) plegado.set(tab.path, next);
  }

  function toggle(key: string) {
    const s = new Set(collapsed);
    if (s.has(key)) s.delete(key);
    else s.add(key);
    fold(s);
  }

  function refold(niveles: number) {
    if (!model) return;
    fold(foldTo(model, niveles));
    tick().then(fit);
  }

  function setDetalle(detalle: Detalle) {
    prefs = { ...prefs, detalle };
    savePrefs(prefs);
    refold(prefs.niveles);
  }

  function setNiveles(v: string) {
    prefs = { ...prefs, niveles: Number(v) };
    savePrefs(prefs);
    refold(prefs.niveles);
  }

  const nodeEl = (key: string) => map?.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`);
  const itemOf = (key: string | null) => laid.items.find((l) => l.n.key === key);

  function center(l: Laid) {
    tx = cw / 2 - (l.x + l.w / 2) * k;
    ty = ch / 2 - (l.y + l.h / 2) * k;
  }

  /** Selecciona, enfoca y, si queda fuera de la vista, centra. */
  async function pick(l: Laid) {
    selected = l.n.key;
    const x = tx + l.x * k, y = ty + l.y * k;
    if (x < 0 || y < 0 || x + l.w * k > cw || y + l.h * k > ch) center(l);
    await tick();
    nodeEl(l.n.key)?.focus({ preventScroll: true });
  }

  /** Despliega hasta la coincidencia `i` y la centra. */
  async function show(i: number) {
    if (!matches.length) return;
    hit = (i + matches.length) % matches.length;
    const m = matches[hit];
    if (m.up.some((key) => collapsed.has(key))) fold(new Set([...collapsed].filter((key) => !m.up.includes(key))));
    selected = m.key;
    await tick();
    const l = itemOf(m.key);
    if (l) center(l);
  }

  function searchKey(e: KeyboardEvent) {
    if (e.key === "Enter") { e.preventDefault(); show(hit + (e.shiftKey ? -1 : 1)); }
    else if (e.key === "Escape" && query) {
      e.preventDefault();
      e.stopPropagation();
      query = "";
    }
  }

  function mapKey(e: KeyboardEvent) {
    const el = e.target as HTMLElement;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") { e.preventDefault(); search?.select(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    // Los botones y el buscador conservan sus teclas.
    if (el !== map && !el.classList.contains("node")) return;
    const cur = itemOf(selected);
    if (e.key === "/") search?.select();
    else if (e.key === "+") zoomAt(1.25, cw / 2, ch / 2);
    else if (e.key === "-") zoomAt(0.8, cw / 2, ch / 2);
    else if (e.key === "0") fit();
    else if (e.key === "Enter") { if (cur) jump(cur); }
    else if (e.key === " ") { if (cur?.n.children.length) toggle(cur.n.key); }
    else if (e.key.startsWith("Arrow")) {
      if (!cur) { if (laid.items[0]) pick(laid.items[0]); }
      else if (e.key === "ArrowLeft") { if (cur.parent) pick(cur.parent); }
      else if (e.key === "ArrowRight") {
        if (cur.collapsed && cur.n.children.length) toggle(cur.n.key);
        else if (cur.kids.length) pick(cur.kids[0]);
      } else {
        const column = laid.items.filter((l) => l.depth === cur.depth).sort((a, b) => a.y - b.y);
        const next = column[column.indexOf(cur) + (e.key === "ArrowUp" ? -1 : 1)];
        if (next) pick(next);
      }
    } else return;
    e.preventDefault();
  }

  async function jump(l: Laid) {
    ws.showMap = false;
    await tick();
    const v = ws.view;
    if (!v) return;
    const pos = Math.min(l.n.pos, v.state.doc.length);
    v.dispatch({
      selection: { anchor: pos },
      effects: EditorView.scrollIntoView(pos, { y: "start", yMargin: 24 }),
    });
    v.focus();
  }

  $effect(() => {
    document.fonts?.ready.then(() => { fontTick++; });
  });

  $effect(() => {
    const id = tab?.id ?? null;
    if (cw > 0 && ch > 0 && fitted !== id) {
      fitted = id;
      untrack(() => {
        collapsed = (tab && plegado.get(tab.path)) || (model ? foldTo(model, prefs.niveles) : new Set());
        selected = null;
        query = "";
        // El foco estaba en el editor, debajo: las teclas deben llegar al esquema.
        map?.focus({ preventScroll: true });
        tick().then(fit);
      });
    }
  });
</script>

<svelte:window onkeydown={(e) => { if (e.key === "Escape" && !e.defaultPrevented) ws.showMap = false; }} />

{#if tab && model}
  <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
  <div
    class="map"
    bind:this={map}
    tabindex="0"
    onkeydown={mapKey}
    onscroll={(e) => { e.currentTarget.scrollLeft = 0; e.currentTarget.scrollTop = 0; }}
    class:panning
    role="application"
    aria-label={t("Esquema de la nota")}
    bind:clientWidth={cw}
    bind:clientHeight={ch}
    use:wheelzoom
    onpointerdown={down}
    onpointermove={move}
    onpointerup={up}
    onpointercancel={up}
    style:background-size="{24 * k}px {24 * k}px"
    style:background-position="{tx}px {ty}px"
  >
    <div class="world" style:transform="translate({tx}px, {ty}px) scale({k})">
      <svg class="edges" width="1" height="1">
        {#each laid.items as l (l.n.key)}
          {#if l.parent}
            <path d={edge(l)} style:stroke={color(l)} />
          {/if}
        {/each}
      </svg>

      {#each laid.items as l (l.n.key)}
        <!-- svelte-ignore a11y_click_events_have_key_events (las teclas las atiende mapKey) -->
        <div
          class="node"
          class:root={l.depth === 0}
          class:detail={l.n.detail}
          class:sel={selected === l.n.key}
          class:found={found.has(l.n.key)}
          class:dim={found.size > 0 && !found.has(l.n.key)}
          role="button"
          tabindex="0"
          data-key={l.n.key}
          title={l.n.text}
          style:left="{l.x}px"
          style:top="{l.y}px"
          style:width="{l.w}px"
          style:height="{l.h}px"
          style:--c={color(l)}
          onfocus={() => (selected = l.n.key)}
          onclick={() => (selected = l.n.key)}
          ondblclick={() => jump(l)}
        >
          {#if l.n.wrap}
            <div class="lines">{#each l.lines as line, i (i)}<span>{line}</span>{/each}</div>
          {:else}
            <span>{l.n.text}</span>
          {/if}
        </div>
        {#if l.n.children.length}
          <button
            class="tog"
            style:left="{l.x + l.w + 4}px"
            style:top="{l.y + l.h / 2 - 8}px"
            style:--c={color(l)}
            title={l.collapsed ? t("Expandir") : t("Contraer")}
            aria-label={l.collapsed ? t("Expandir") : t("Contraer")}
            onclick={() => toggle(l.n.key)}
          >
            {l.collapsed ? descendants(l.n) : "−"}
          </button>
        {/if}
      {/each}
    </div>

    <div class="top ctrl">
      <div class="chip">{t("Esquema · {nombre}", { nombre: tab.name })}</div>
      <div class="bar">
        <input
          bind:this={search}
          bind:value={query}
          type="search"
          placeholder={t("Buscar en el esquema")}
          aria-label={t("Buscar en el esquema")}
          oninput={() => { hit = 0; tick().then(() => show(0)); }}
          onkeydown={searchKey}
        />
        {#if query.trim()}
          <span class="count" aria-live="polite">{matches.length ? t("{i} de {n}", { i: hit + 1, n: matches.length }) : t("Sin resultados")}</span>
        {/if}
      </div>
      <div class="bar" role="group" aria-label={t("Nivel de detalle")}>
        {#each [t("Títulos"), t("Puntos clave"), t("Completo")] as label, i (i)}
          <button class="seg" aria-pressed={prefs.detalle === i + 1} onclick={() => setDetalle((i + 1) as Detalle)}>{label}</button>
        {/each}
      </div>
      <div class="bar depth" title={t("Profundidad máxima")}>
        <Select
          value={String(prefs.niveles)}
          label={t("Profundidad máxima")}
          onchange={setNiveles}
          options={[
            { value: "0", label: t("Todos los niveles") },
            { value: "1", label: t("1 nivel") },
            ...[2, 3, 4, 5, 6].map((n) => ({ value: String(n), label: t("{n} niveles", { n }) })),
          ]}
        />
      </div>
    </div>

    <div class="ctrls ctrl">
      <button title={t("Acercar")} aria-label={t("Acercar")} onclick={() => zoomAt(1.25, cw / 2, ch / 2)}><Icon name="plus" size={16} /></button>
      <button title={t("Alejar")} aria-label={t("Alejar")} onclick={() => zoomAt(0.8, cw / 2, ch / 2)}><Icon name="minus" size={16} /></button>
      <button title={t("Ajustar a la vista")} aria-label={t("Ajustar a la vista")} onclick={fit}><Icon name="fit" size={16} /></button>
      <span class="sep"></span>
      <button title={t("Expandir todo")} aria-label={t("Expandir todo")} onclick={() => refold(0)}><Icon name="expand" size={16} /></button>
      <button title={t("Contraer ramas")} aria-label={t("Contraer ramas")} onclick={() => refold(1)}><Icon name="collapse" size={16} /></button>
      <span class="sep"></span>
      <button title={t("Exportar como SVG…")} aria-label={t("Exportar como SVG…")} onclick={() => exportarSvg(tab.path)}><Icon name="download" size={16} /></button>
      <button title={t("Insertar en la nota")} aria-label={t("Insertar en la nota")} onclick={() => insertarEsquema(tab.path)}><Icon name="image" size={16} /></button>
      <span class="sep"></span>
      <button title={t("Cerrar (Esc)")} aria-label={t("Cerrar esquema")} onclick={() => (ws.showMap = false)}><Icon name="x" size={16} /></button>
    </div>

    <div class="hint">
      {#if model.children.length}
        {t("Doble clic o Intro para ir a la línea · flechas para moverte · Espacio pliega · Ctrl+F busca")}
      {:else}
        {t("Esta nota no tiene apartados todavía: añade títulos con ## o ### para ver el esquema.")}
      {/if}
    </div>
  </div>
{/if}

<style>
  .map {
    position: absolute;
    inset: 0;
    z-index: 5;
    overflow: hidden;
    background-color: var(--pane);
    background-image: radial-gradient(circle, var(--dot) 1.2px, transparent 1.4px);
    cursor: grab;
    user-select: none;
    -webkit-user-select: none;
  }
  .map.panning { cursor: grabbing; }
  .world { position: absolute; left: 0; top: 0; transform-origin: 0 0; }
  .edges { position: absolute; left: 0; top: 0; overflow: visible; pointer-events: none; }
  .edges path { fill: none; stroke-width: 2; stroke-linecap: round; opacity: .75; }

  .node {
    position: absolute;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    padding: 0 12px;
    background: var(--raised);
    border: 1.5px solid var(--c);
    border-radius: 9px;
    color: var(--text);
    font-size: 13px;
    cursor: pointer;
    outline: none;
  }
  .node span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .lines { display: flex; flex-direction: column; min-width: 0; line-height: 17px; }
  .node.detail { border-width: 1px; background: var(--pane); }
  .node.found { box-shadow: 0 0 0 3px var(--match-border); }
  .node.dim { opacity: .45; }
  .node:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .map:focus { outline: none; }
  .node:hover { background: var(--raised-hover); }
  .node.sel { box-shadow: 0 0 0 3px color-mix(in srgb, var(--c) 40%, transparent); }
  .node.root {
    justify-content: center;
    background: var(--c);
    color: var(--on-accent);
    font-size: 15px;
    font-weight: 600;
    border-radius: 12px;
  }
  .node.root:hover { filter: brightness(1.08); }

  .tog {
    position: absolute;
    width: 16px;
    height: 16px;
    padding: 0;
    display: grid;
    place-items: center;
    background: var(--raised);
    border: 1.5px solid var(--c);
    border-radius: 50%;
    color: var(--text);
    font-size: 9px;
    line-height: 1;
    cursor: pointer;
  }
  .tog:hover { background: var(--c); color: var(--pane); }

  .top {
    position: absolute;
    top: 12px;
    left: 12px;
    right: 64px;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    pointer-events: none;
  }
  .top > * { pointer-events: auto; }
  .bar {
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 2px;
    background: var(--raised);
    border: 1px solid var(--border);
    border-radius: 8px;
  }
  .bar input { width: 170px; height: 24px; padding: 0 8px; background: var(--field); border: 1px solid transparent; border-radius: 6px; color: var(--text); font: inherit; font-size: 12px; }
  .bar input:focus-visible { outline: none; border-color: var(--accent); }
  .count { padding: 0 6px; font-size: 11px; color: var(--muted); }
  .seg { height: 24px; padding: 0 8px; background: none; border: 0; border-radius: 6px; color: var(--muted); font: inherit; font-size: 12px; cursor: pointer; }
  .seg:hover { background: var(--raised-hover); color: var(--strong); }
  .seg[aria-pressed="true"] { background: var(--accent); color: var(--on-accent); }
  .depth { width: 160px; }
  .depth :global(.sel-btn) { height: 24px; font-size: 12px; }
  .chip {
    padding: 5px 12px;
    background: var(--raised);
    border: 1px solid var(--border);
    border-radius: 8px;
    font-size: 12px;
    color: var(--text);
    max-width: 260px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .ctrls {
    position: absolute;
    top: 12px;
    right: 12px;
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 4px;
    background: var(--raised);
    border: 1px solid var(--border);
    border-radius: 10px;
  }
  .ctrls button {
    width: 30px;
    height: 30px;
    display: grid;
    place-items: center;
    background: none;
    border: 0;
    border-radius: 6px;
    color: var(--muted);
    font-size: 16px;
    cursor: pointer;
  }
  .ctrls button:hover { background: var(--raised-hover); color: var(--strong); }
  .sep { height: 1px; background: var(--border); margin: 3px 4px; }
  .hint {
    position: absolute;
    left: 12px;
    bottom: 10px;
    font-size: 11px;
    color: var(--muted);
    pointer-events: none;
  }
</style>