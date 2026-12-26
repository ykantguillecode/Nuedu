<script lang="ts">
  import { tick, untrack } from "svelte";
  import { EditorView } from "@codemirror/view";
  import { ws } from "./workspace.svelte";
  import { splitFm } from "./frontmatter";
  import Icon from "./Icon.svelte";
  import { t } from "./i18n.svelte";

  type MNode = { key: string; text: string; level: number; pos: number; children: MNode[]; branch: number };
  type Laid = {
    n: MNode; depth: number; x: number; y: number; w: number; h: number;
    parent: Laid | null; kids: Laid[]; collapsed: boolean; sub: number;
  };

  const PALETTE = [1, 2, 3, 4, 5, 6].map((i) => `var(--map-${i})`);
  const ROOT_COLOR = "var(--accent)";
  const NODE_H = 34, ROOT_H = 46, GAP_X = 64, GAP_Y = 12, MAX_W = 260, MAX_ROOT_W = 340;
  const HEADING = /^(#{1,6})[ \t]+(.+?)[ \t]*#*[ \t]*$/;

  const tab = $derived(ws.active?.kind === "note" ? ws.active : null);

  let cw = $state(0);
  let ch = $state(0);
  let tx = $state(0);
  let ty = $state(0);
  let k = $state(1);
  let panning = $state(false);
  let selected = $state<string | null>(null);
  let collapsed = $state<Set<string>>(new Set());
  let fontTick = $state(0);
  let last = { x: 0, y: 0 };
  let fitted: number | null = null;
  let ctx: CanvasRenderingContext2D | null = null;

  // ---------- Interpretar el Markdown ----------
  const clean = (s: string) =>
    s.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/\*\*|__|~~|`|\*/g, "").trim();

  function parse(md: string, fallback: string): MNode {
    const start = splitFm(md).bodyStart;
    const items: { level: number; text: string; pos: number }[] = [];
    let off = start;
    let fence = false;
    for (const line of md.slice(start).split("\n")) {
      if (/^\s*(```|~~~)/.test(line)) fence = !fence;
      else if (!fence) {
        const m = HEADING.exec(line);
        if (m) items.push({ level: m[1].length, text: clean(m[2]), pos: off });
      }
      off += line.length + 1;
    }
    let rootText = fallback;
    let rootPos = start;
    let from = 0;
    if (items.length && items[0].level === 1) {
      rootText = items[0].text || fallback;
      rootPos = items[0].pos;
      from = 1;
    }
    const root: MNode = { key: "root", text: rootText, level: 0, pos: rootPos, children: [], branch: 0 };
    const stack: MNode[] = [root];
    for (const it of items.slice(from)) {
      while (stack.length > 1 && stack[stack.length - 1].level >= it.level) stack.pop();
      const parent = stack[stack.length - 1];
      const node: MNode = {
        key: `${parent.key}/${parent.children.length}:${it.text}`,
        text: it.text || t("(sin título)"),
        level: it.level,
        pos: it.pos,
        children: [],
        branch: parent === root ? root.children.length : parent.branch,
      };
      parent.children.push(node);
      stack.push(node);
    }
    return root;
  }

  // ---------- Medir y colocar ----------
  function textW(s: string, root: boolean): number {
    ctx ??= document.createElement("canvas").getContext("2d");
    if (!ctx) return s.length * 7.5;
    ctx.font = root
      ? "600 15px 'Inter Variable', system-ui, sans-serif"
      : "13px 'Inter Variable', system-ui, sans-serif";
    return ctx.measureText(s).width;
  }
  const widthOf = (s: string, root: boolean) =>
    root
      ? Math.min(MAX_ROOT_W, Math.max(120, Math.ceil(textW(s, true)) + 36))
      : Math.min(MAX_W, Math.max(72, Math.ceil(textW(s, false)) + 28));

  function layout(root: MNode, hidden: Set<string>) {
    const all: Laid[] = [];
    const colW: number[] = [];
    const build = (n: MNode, depth: number, parent: Laid | null): Laid => {
      const isRoot = depth === 0;
      const l: Laid = {
        n, depth, x: 0, y: 0, w: widthOf(n.text, isRoot), h: isRoot ? ROOT_H : NODE_H,
        parent, kids: [], collapsed: hidden.has(n.key), sub: 0,
      };
      colW[depth] = Math.max(colW[depth] ?? 0, l.w);
      all.push(l);
      if (!l.collapsed) l.kids = n.children.map((c) => build(c, depth + 1, l));
      return l;
    };
    const top = build(root, 0, null);
    const xs: number[] = [0];
    for (let d = 1; d < colW.length; d++) xs[d] = xs[d - 1] + colW[d - 1] + GAP_X;

    const size = (l: Laid): number => {
      const s = l.kids.reduce((a, c) => a + size(c), 0);
      l.sub = Math.max(s, l.h + GAP_Y);
      return l.sub;
    };
    const place = (l: Laid, y0: number) => {
      l.x = xs[l.depth];
      if (!l.kids.length) { l.y = y0 + (l.sub - l.h) / 2; return; }
      const s = l.kids.reduce((a, c) => a + c.sub, 0);
      let t = y0 + (l.sub - s) / 2;
      for (const c of l.kids) { place(c, t); t += c.sub; }
      const a = l.kids[0], z = l.kids[l.kids.length - 1];
      l.y = (a.y + a.h / 2 + z.y + z.h / 2) / 2 - l.h / 2;
    };
    size(top);
    place(top, 0);

    const minY = Math.min(...all.map((l) => l.y));
    const maxY = Math.max(...all.map((l) => l.y + l.h));
    const maxX = Math.max(...all.map((l) => l.x + l.w + (l.n.children.length ? 24 : 0)));
    return { items: all, minX: 0, maxX, minY, maxY };
  }

  const model = $derived(tab ? parse(tab.content, tab.name) : null);
  const laid = $derived.by(() => {
    fontTick;
    if (!model) return { items: [] as Laid[], minX: 0, maxX: 0, minY: 0, maxY: 0 };
    return layout(model, collapsed);
  });

  const descendants = (n: MNode): number => n.children.reduce((a, c) => a + 1 + descendants(c), 0);
  const color = (l: Laid) => (l.depth === 0 ? ROOT_COLOR : PALETTE[l.n.branch % PALETTE.length]);

  function edge(l: Laid) {
    const p = l.parent!;
    const x1 = p.x + p.w + 20, y1 = p.y + p.h / 2;
    const x2 = l.x, y2 = l.y + l.h / 2;
    const dx = (x2 - x1) * 0.5;
    return `M${x1} ${y1} C${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
  }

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
    if (e.button !== 0 || (e.target as HTMLElement).closest(".node,.tog,.ctrls")) return;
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
  function toggle(key: string) {
    const s = new Set(collapsed);
    if (s.has(key)) s.delete(key);
    else s.add(key);
    collapsed = s;
  }

  function collapseAll() {
    if (!model) return;
    const s = new Set<string>();
    const walk = (n: MNode, depth: number) => {
      if (n.children.length && depth >= 1) s.add(n.key);
      n.children.forEach((c) => walk(c, depth + 1));
    };
    walk(model, 0);
    collapsed = s;
    tick().then(fit);
  }
  function expandAll() {
    collapsed = new Set();
    tick().then(fit);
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
        collapsed = new Set();
        selected = null;
        tick().then(fit);
      });
    }
  });
</script>

<svelte:window onkeydown={(e) => { if (e.key === "Escape") ws.showMap = false; }} />

{#if tab && model}
  <div
    class="map"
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
        <div
          class="node"
          class:root={l.depth === 0}
          class:sel={selected === l.n.key}
          role="button"
          tabindex="0"
          title={l.n.text}
          style:left="{l.x}px"
          style:top="{l.y}px"
          style:width="{l.w}px"
          style:height="{l.h}px"
          style:--c={color(l)}
          onclick={() => (selected = l.n.key)}
          ondblclick={() => jump(l)}
          onkeydown={(e) => { if (e.key === "Enter") jump(l); }}
        >
          <span>{l.n.text}</span>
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

    <div class="chip">{t("Esquema · {nombre}", { nombre: tab.name })}</div>

    <div class="ctrls">
      <button title={t("Acercar")} aria-label={t("Acercar")} onclick={() => zoomAt(1.25, cw / 2, ch / 2)}><Icon name="plus" size={16} /></button>
      <button title={t("Alejar")} aria-label={t("Alejar")} onclick={() => zoomAt(0.8, cw / 2, ch / 2)}><Icon name="minus" size={16} /></button>
      <button title={t("Ajustar a la vista")} aria-label={t("Ajustar a la vista")} onclick={fit}><Icon name="fit" size={16} /></button>
      <span class="sep"></span>
      <button title={t("Expandir todo")} aria-label={t("Expandir todo")} onclick={expandAll}><Icon name="expand" size={16} /></button>
      <button title={t("Contraer ramas")} aria-label={t("Contraer ramas")} onclick={collapseAll}><Icon name="collapse" size={16} /></button>
      <span class="sep"></span>
      <button title={t("Cerrar (Esc)")} aria-label={t("Cerrar esquema")} onclick={() => (ws.showMap = false)}><Icon name="x" size={16} /></button>
    </div>

    <div class="hint">
      {#if model.children.length}
        {t("Doble clic en un nodo para ir a ese apartado · arrastra para mover · rueda para hacer zoom")}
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

  .chip {
    position: absolute;
    top: 12px;
    left: 12px;
    padding: 5px 12px;
    background: var(--raised);
    border: 1px solid var(--border);
    border-radius: 8px;
    font-size: 12px;
    color: var(--text);
    max-width: 50%;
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