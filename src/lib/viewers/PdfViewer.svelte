<!-- Páginas dibujadas por pdfium, con una capa de texto transparente para seleccionar y buscar. -->
<script lang="ts">
  import { tick, type Snippet } from "svelte";
  import { archivos, type Fragmento } from "../api/archivos";
  import { guardarSeleccion } from "../features/escritorio";
  import { t, tError } from "../i18n.svelte";
  import Icon from "../Icon.svelte";
  import { viewerFocus } from "../actions";
  import { contextmenu } from "../menu";
  import { ws } from "../workspace.svelte";

  let { path, actions, fallback }: { path: string; actions: Snippet; fallback: Snippet } = $props();

  let pages = $state.raw<[number, number][] | null>(null);
  let error = $state("");
  let zoom = $state<number | "fit">("fit");
  let boxWidth = $state(0);
  let current = $state(0);
  let visible = $state<boolean[]>([]);
  let texts = $state.raw<Record<number, Fragmento[]>>({});
  let query = $state("");
  let matches = $state.raw<{ p: number; j: number }[]>([]);
  let at = $state(0);
  /** Búsqueda cuyos resultados se muestran, y la última pedida. */
  let searched = $state("");
  let wanted = "";
  let stage = $state<HTMLDivElement>();
  let searchBox = $state<HTMLInputElement>();

  const widest = $derived(Math.max(1, ...(pages ?? []).map(([w]) => w)));
  const scale = $derived(zoom === "fit" ? Math.max(0.1, (boxWidth - 40) / widest) : zoom);
  // 100 % = tamaño de impresión (72 puntos son 96 px).
  const percent = $derived(Math.round((scale * 72 * 100) / 96));
  const hits = $derived(new Set(matches.map((m) => `${m.p}:${m.j}`)));
  const active = $derived(matches[at] ? `${matches[at].p}:${matches[at].j}` : "");

  $effect(() => {
    archivos.pdfInfo(path).then((i) => (pages = i.paginas), (e) => (error = tError(e)));
  });

  const requests = new Map<number, Promise<Fragmento[]>>();
  function loadText(i: number) {
    let r = requests.get(i);
    if (!r) {
      r = archivos.pdfText(path, i).catch(() => []);
      requests.set(i, r);
      void r.then((f) => (texts = { ...texts, [i]: f }));
    }
    return r;
  }

  // Solo se dibujan las páginas cercanas a la vista.
  $effect(() => {
    if (!pages || !stage) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const i = Number((e.target as HTMLElement).dataset.page);
          visible[i] = e.isIntersecting;
          if (e.isIntersecting) void loadText(i);
        }
      },
      { root: stage, rootMargin: "800px 0px" },
    );
    stage.querySelectorAll("[data-page]").forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  });

  function paint(canvas: HTMLCanvasElement, param: { i: number; width: number }) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let turn = 0;
    async function draw({ i, width }: { i: number; width: number }) {
      const mine = ++turn;
      try {
        const data = await archivos.pdfPage(path, i, width);
        if (mine !== turn) return;
        const [w, h] = new Uint32Array(data, 0, 2);
        canvas.width = w;
        canvas.height = h;
        canvas.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(data, 8), w, h), 0, 0);
      } catch (e) {
        ws.status = tError(e);
      }
    }
    void draw(param);
    return {
      // Al redimensionar se espera a que pare; mientras, el CSS estira lo ya dibujado.
      update(next: { i: number; width: number }) {
        if (next.width === param.width) return;
        param = next;
        clearTimeout(timer);
        timer = setTimeout(() => draw(param), 150);
      },
      destroy() {
        clearTimeout(timer);
        turn++;
      },
    };
  }

  /** Estira cada línea de texto hasta ocupar lo mismo que en la imagen. */
  function stretch(node: HTMLElement, width: number) {
    const apply = (target: number) =>
      requestAnimationFrame(() => {
        if (node.offsetWidth) node.style.transform = `scaleX(${target / node.offsetWidth})`;
      });
    apply(width);
    return { update: apply };
  }

  const pageEl = (i: number) => stage?.querySelector<HTMLElement>(`[data-page="${i}"]`);

  function go(i: number) {
    if (!pages || !stage) return;
    const n = Math.min(pages.length - 1, Math.max(0, i || 0));
    stage.scrollTop = pageEl(n)!.offsetTop - 12;
    current = n;
  }

  function onscroll() {
    if (!pages || !stage) return;
    const line = stage.scrollTop + stage.clientHeight / 3;
    let i = 0;
    while (i + 1 < pages.length && pageEl(i + 1)!.offsetTop <= line) i++;
    current = i;
  }

  async function setZoom(next: number | "fit") {
    if (!stage) return;
    const where = stage.scrollTop / Math.max(1, stage.scrollHeight);
    const center = (stage.scrollLeft + stage.clientWidth / 2) / Math.max(1, stage.scrollWidth);
    zoom = next === "fit" ? next : Math.min(8, Math.max(0.2, next));
    await tick();
    stage.scrollTop = where * stage.scrollHeight;
    stage.scrollLeft = center * stage.scrollWidth - stage.clientWidth / 2;
  }

  const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

  function reveal() {
    const m = matches[at];
    if (!m || !pages || !stage) return;
    const f = texts[m.p][m.j];
    const [w, h] = pages[m.p];
    const page = pageEl(m.p)!;
    stage.scrollTop = page.offsetTop + f.y * h * scale - stage.clientHeight / 3;
    stage.scrollLeft = page.offsetLeft + f.x * w * scale - stage.clientWidth / 3;
  }

  // shortcut: solo encuentra dentro de una línea; unir líneas si se echa en falta.
  async function search(step: 1 | -1) {
    if (!pages) return;
    const q = plain(query.trim());
    if (q !== searched) {
      if (q === wanted) return;
      wanted = q;
      const found: { p: number; j: number }[] = [];
      for (let p = 0; q && p < pages.length; p++) {
        const lines = await loadText(p);
        if (wanted !== q) return;
        lines.forEach((f, j) => { if (plain(f.texto).includes(q)) found.push({ p, j }); });
      }
      await tick();
      searched = q;
      matches = found;
      at = Math.max(0, found.findIndex((m) => m.p >= current));
    } else if (matches.length) {
      at = (at + step + matches.length) % matches.length;
    }
    reveal();
  }

  function menu() {
    const text = window.getSelection()?.toString() ?? "";
    return [
      { label: t("Copiar"), hint: "Ctrl+C", disabled: !text, action: () => navigator.clipboard.writeText(text).catch(() => { ws.status = t("No se pudo acceder al portapapeles"); }) },
      { label: t("Guardar selección como nota nueva…"), disabled: !text, action: () => guardarSeleccion(text) },
    ];
  }

  function onkeydown(e: KeyboardEvent) {
    const typing = (e.target as HTMLElement).tagName === "INPUT";
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === "f") searchBox?.select();
    else if (typing || e.altKey) return;
    else if (e.key === "+" || e.key === "=") void setZoom(scale * 1.2);
    else if (e.key === "-") void setZoom(scale / 1.2);
    else if (e.key === "0") void setZoom("fit");
    // Con la página más ancha que la vista, las flechas desplazan.
    else if (!mod && e.key === "ArrowRight" && stage && stage.scrollWidth <= stage.clientWidth) go(current + 1);
    else if (!mod && e.key === "ArrowLeft" && stage && stage.scrollWidth <= stage.clientWidth) go(current - 1);
    else return;
    e.preventDefault();
  }

  function onwheel(e: WheelEvent) {
    if (!e.ctrlKey) return;
    e.preventDefault();
    void setZoom(scale * (e.deltaY < 0 ? 1.1 : 1 / 1.1));
  }

</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="viewer" {onkeydown}>
  <div class="vbar">
    {#if pages && !error}
    <button class="icon-btn" title={t("Página anterior")} aria-label={t("Página anterior")} disabled={current === 0} onclick={() => go(current - 1)}><Icon name="left" size={16} /></button>
    <input class="num" type="number" min="1" max={pages?.length ?? 1} value={current + 1} aria-label={t("Número de página")} onchange={(e) => go(e.currentTarget.valueAsNumber - 1)} />
    <span>/ {pages?.length ?? "…"}</span>
    <button class="icon-btn" title={t("Página siguiente")} aria-label={t("Página siguiente")} disabled={!pages || current >= pages.length - 1} onclick={() => go(current + 1)}><Icon name="right" size={16} /></button>
    <button class="icon-btn" title={t("Alejar")} aria-label={t("Alejar")} onclick={() => setZoom(scale / 1.2)}><Icon name="minus" size={16} /></button>
    <span class="percent">{percent} %</span>
    <button class="icon-btn" title={t("Acercar")} aria-label={t("Acercar")} onclick={() => setZoom(scale * 1.2)}><Icon name="plus" size={16} /></button>
    <button class="icon-btn" class:on={zoom === "fit"} title={t("Ajustar al ancho")} aria-label={t("Ajustar al ancho")} aria-pressed={zoom === "fit"} onclick={() => setZoom("fit")}><Icon name="fit" size={16} /></button>
    <span class="grow"></span>
    <input
      class="find"
      type="search"
      bind:this={searchBox}
      bind:value={query}
      placeholder={t("Buscar en el PDF")}
      aria-label={t("Buscar en el PDF")}
      oninput={() => { if (!query) { searched = wanted = ""; matches = []; } }}
      onkeydown={(e) => {
        if (e.key === "Enter") void search(e.shiftKey ? -1 : 1);
        else if (e.key === "Escape") {
          // Sin esto el campo se vacía solo y queda el «1 de 1».
          e.preventDefault();
          query = searched = wanted = "";
          matches = [];
          stage?.focus();
        }
      }}
    />
    <span role="status">{query && plain(query.trim()) === searched ? (matches.length ? t("{n} de {total}", { n: at + 1, total: matches.length }) : t("Sin resultados")) : ""}</span>
    <button class="icon-btn" title={t("Coincidencia anterior")} aria-label={t("Coincidencia anterior")} disabled={!query} onclick={() => search(-1)}><Icon name="left" size={16} /></button>
    <button class="icon-btn" title={t("Coincidencia siguiente")} aria-label={t("Coincidencia siguiente")} disabled={!query} onclick={() => search(1)}><Icon name="right" size={16} /></button>
    {:else}
    <span class="grow"></span>
    {/if}
    {@render actions()}
  </div>

  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <div class="stage" role="region" aria-label={t("Documento PDF")} tabindex="0" bind:this={stage} bind:clientWidth={boxWidth} {onscroll} {onwheel} use:contextmenu={menu} use:viewerFocus>
    {#if error}
      <div class="notice"><p>{error}</p>{@render fallback()}</div>
    {:else if !pages}
      <p class="notice">{t("Cargando…")}</p>
    {:else}
      {#each pages as [w, h], i (i)}
        <div class="page" data-page={i} style:width="{w * scale}px" style:height="{h * scale}px">
          {#if visible[i]}
            <canvas use:paint={{ i, width: Math.min(4096, Math.round(w * scale * devicePixelRatio)) }}></canvas>
            {#each texts[i] ?? [] as f, j (j)}
              <span
                class:hit={hits.has(`${i}:${j}`)}
                class:current={active === `${i}:${j}`}
                style:left="{f.x * 100}%"
                style:top="{f.y * 100}%"
                style:height="{f.h * h * scale}px"
                style:font-size="{f.h * h * scale * 0.9}px"
                use:stretch={f.w * w * scale}>{f.texto}</span>
            {/each}
          {/if}
        </div>
      {/each}
    {/if}
  </div>
</div>

<style>
  .viewer { flex: 1; min-height: 0; display: flex; flex-direction: column; }
  .num { width: 52px; text-align: right; }
  .find { width: 160px; }
  .percent { min-width: 42px; text-align: center; }
  .stage { position: relative; padding: 12px 0; }
  .page { position: relative; margin: 0 auto 12px; background: #fff; box-shadow: 0 2px 12px var(--shadow); overflow: hidden; }
  canvas { display: block; width: 100%; height: 100%; }
  .page span { position: absolute; white-space: pre; line-height: 1; transform-origin: 0 0; color: transparent; cursor: text; user-select: text; -webkit-user-select: text; }
  .page span::selection { background: rgba(0, 120, 212, .35); color: transparent; }
  .page span.hit { background: rgba(229, 162, 74, .4); }
  .page span.current { background: rgba(0, 120, 212, .45); outline: 2px solid var(--accent); }
</style>
