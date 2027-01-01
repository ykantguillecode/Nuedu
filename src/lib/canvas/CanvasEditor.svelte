<!-- Lienzo a mano: trazos terminados en un SVG y, encima, el trazo en curso y la selección. -->
<script lang="ts">
  import { onDestroy, onMount, untrack, type Snippet } from "svelte";
  import { api } from "../api";
  import { tinta, type Entrada, type Lapiz } from "../api/tinta";
  import { extraerTexto, revisar } from "../features/reconocer";
  import { t, tError } from "../i18n.svelte";
  import Icon from "../Icon.svelte";
  import ImageViewer from "../viewers/ImageViewer.svelte";
  import { viewerFocus } from "../actions";
  import { ws } from "../workspace.svelte";
  import { aGrafica, ejes, type Ejes } from "./boceto";
  import { Cuaderno, cuadernos } from "./guardado";
  import { anotar, dentro, deshacer, historia, limites, mover, rehacer, tocados, type Caja, type Trazo } from "./model";
  import { aSvg, deSvg } from "./svg";

  let { path, name, version, actions, fallback }: { path: string; name: string; version: number; actions: Snippet; fallback: Snippet } = $props();

  // Se fijan al montar: las props siguen a la pestaña activa y un guardado tardío iría a otra ruta.
  const ruta = untrack(() => path);
  const nombre = untrack(() => name);

  const COLORES = [["#1a1a1a", t("Negro")], ["#c62828", t("Rojo")], ["#1565c0", t("Azul")], ["#2e7d32", t("Verde")]];
  const GROSORES = [[3, t("Fino")], [6, t("Medio")], [12, t("Grueso")]] as const;
  type Herramienta = "lapiz" | "borrador" | "seleccion";
  const HERRAMIENTAS = [["lapiz", "edit", t("Lápiz")], ["borrador", "eraser", t("Borrador")], ["seleccion", "select", t("Seleccionar")]] as const;
  type Vivo = { entradas: Entrada[]; color: string; grosor: number; d: string; enVuelo: boolean; fin: boolean; acabar: (r: Trazo | null) => void };
  type Gesto =
    | { tipo: "dedo"; x: number; y: number }
    | { tipo: "trazo"; vivo: Vivo; t0: number }
    | { tipo: "borrar"; antes: Trazo[] }
    | { tipo: "caja"; caja: Caja }
    | { tipo: "ejes"; caja: Caja }
    | { tipo: "mover"; x: number; y: number; dx: number; dy: number };

  let estado = $state<"leyendo" | "listo" | "imagen">("leyendo");
  let h = $state.raw(historia([]));
  let tam = $state.raw({ ancho: 794, alto: 1123 });
  let vivos = $state.raw<{ d: string; color: string }[]>([]);
  let elegidos = $state.raw(new Set<Trazo>());
  let gesto = $state.raw<Gesto | null>(null);
  let herramienta = $state<Herramienta>("lapiz");
  let color = $state(COLORES[0][0]);
  let grosor = $state<number>(GROSORES[1][0]);
  let zoom = $state(1);
  let conflicto = $state(false);
  let sinPresion = $state(false);
  let leyendo = $state(false);
  /** Gráfica a medio hacer: los trazos elegidos y sus ejes, si se ven. */
  let grafica = $state.raw<{ trazos: Trazo[]; ejes: Ejes | null } | null>(null);
  let rango = $state({ xmin: 0, xmax: 10, ymin: 0, ymax: 10 });
  let stage = $state<HTMLDivElement>();
  let hoja = $state<HTMLDivElement>();
  let cuaderno: Cuaderno;
  let puntero: number | null = null;
  let lapiz: Lapiz = { presion: null, borrador: false };
  const enCurso = new Set<Vivo>();

  const marco = $derived(elegidos.size ? limites(elegidos) : null);

  /** Lee un SVG del lienzo y recalcula sus contornos; false si no es editable. */
  async function cargar(svg: string) {
    const l = deSvg(svg);
    if (!l) return false;
    if (l.trazos.length) {
      const d = await tinta.contornos(l.trazos.map((x) => [x.puntos, x.grosor]));
      l.trazos.forEach((x, i) => (x.d = d[i]));
    }
    tam = { ancho: l.ancho, alto: l.alto };
    h = historia(l.trazos);
    elegidos = new Set();
    return true;
  }

  async function montar() {
    await ws.run(async () => {
      // Puede quedar sin escribir lo de antes: entonces se sigue con ello.
      const previo = cuadernos.get(ruta);
      const limpio = previo ? await previo.vaciar() : true;
      cuaderno = previo && !limpio ? previo : new Cuaderno(await api.read(ruta), (esperado, svg) => api.saveNote(ruta, esperado, svg));
      cuaderno.avisar = (e) => {
        if (e === undefined) conflicto = true;
        else ws.fail(t("No se pudo guardar «{nombre}»: {error}", { nombre, error: tError(e) }));
      };
      conflicto = cuaderno.conflicto !== null;
      if (!(await cargar(cuaderno.pendiente ?? cuaderno.disco))) return;
      cuadernos.set(ruta, cuaderno);
      estado = "listo";
    });
    if (estado === "leyendo") estado = "imagen";
  }

  onMount(() => {
    const off = tinta.alLapiz((l) => {
      lapiz = l;
      if (localStorage.getItem("nuedu_lapiz")) console.debug("lapiz", performance.now(), l);
      // El aviso de GDK puede llegar después del `pointerdown` del extremo borrador.
      if (l.borrador && gesto?.tipo === "trazo") {
        descartar(gesto.vivo);
        gesto = { tipo: "borrar", antes: h.trazos };
      }
    });
    void montar();
    return () => void off.then((f) => f()).catch(() => {});
  });

  onDestroy(() => {
    if (gesto?.tipo === "trazo") descartar(gesto.vivo);
    // Si no se puede escribir, se queda en `cuadernos` y cerrar la ventana avisa.
    const c = cuaderno;
    void c?.vaciar().then((ok) => { if (ok && cuadernos.get(ruta) === c) cuadernos.delete(ruta); });
  });

  // Cambios hechos fuera: se recarga si no hay nada pendiente (si lo hay, guardar dará conflicto).
  $effect(() => {
    void version;
    if (estado !== "listo") return;
    const libre = () => cuaderno.pendiente === null && !enCurso.size;
    if (!libre()) return;
    void api.read(ruta).then(async (svg) => {
      if (svg === cuaderno.disco || !libre()) return;
      cuaderno.disco = svg;
      if (!(await cargar(svg))) estado = "imagen";
    }, () => {});
  });

  const guardar = () => cuaderno.cambiar(aSvg({ ...tam, trazos: h.trazos }));

  function aplicar(trazos: Trazo[]) {
    h = anotar(h, trazos);
    elegidos = new Set();
    guardar();
  }

  function paso(f: typeof deshacer) {
    const nueva = f(h);
    if (nueva === h) return;
    h = nueva;
    elegidos = new Set();
    guardar();
  }

  /** La selección o, sin ella, todo el lienzo. */
  const zona = () => (elegidos.size ? h.trazos.filter((x) => elegidos.has(x)) : h.trazos);

  async function aTexto() {
    leyendo = true;
    await extraerTexto(zona(), ruta);
    leyendo = false;
  }

  function pedirGrafica() {
    const trazos = zona();
    grafica = { trazos, ejes: ejes(trazos) };
  }

  function crearGrafica() {
    if (!grafica?.ejes) return;
    try {
      const texto = aGrafica(grafica.trazos, grafica.ejes, rango);
      grafica = null;
      void revisar({ titulo: t("Gráfica del lienzo"), texto, lienzo: ruta });
    } catch (e) {
      ws.fail(tError(e));
    }
  }

  const borrarElegidos = () => { if (elegidos.size) aplicar(h.trazos.filter((x) => !elegidos.has(x))); };

  /** Añade un paso a la cola que `vaciar` espera antes de escribir. */
  function encolar(f: () => Promise<void>) {
    const anterior = cuaderno.acabando;
    cuaderno.acabando = anterior.then(f).catch((e) => ws.fail(tError(e)));
  }

  const pintar = () => (vivos = [...enCurso].map(({ d, color }) => ({ d, color })));

  /** Una sola petición en vuelo por trazo; al volver, otra si llegaron puntos. */
  async function calcular(v: Vivo) {
    if (v.enVuelo) return;
    v.enVuelo = true;
    try {
      let n: number, fin: boolean;
      do {
        n = v.entradas.length;
        fin = v.fin;
        const r = await tinta.trazar(v.entradas.slice(), v.grosor, fin);
        if (!enCurso.has(v)) return;
        v.d = r.d;
        pintar();
        if (fin) v.acabar({ ...r, color: v.color, grosor: v.grosor });
      } while (!fin && (v.entradas.length !== n || v.fin));
    } catch (e) {
      ws.fail(tError(e));
      v.acabar(null);
    } finally {
      v.enVuelo = false;
    }
  }

  function descartar(v: Vivo) {
    v.acabar(null);
    enCurso.delete(v);
    pintar();
  }

  function empezar(entradas: Entrada[]): Vivo {
    let resolve!: Vivo["acabar"];
    const promise = new Promise<Trazo | null>((r) => (resolve = r));
    const v: Vivo = { entradas, color, grosor, d: "", enVuelo: false, fin: false, acabar: resolve };
    enCurso.add(v);
    // En cola desde el principio: los trazos se apilan en el orden en que se empezaron.
    encolar(async () => {
      const trazo = await promise;
      if (!trazo) return;
      enCurso.delete(v);
      pintar();
      const abajo = limites([trazo]).y2;
      if (abajo > tam.alto - 150) tam = { ...tam, alto: Math.ceil(abajo) + 560 };
      aplicar([...h.trazos, trazo]);
    });
    return v;
  }

  function aHoja(e: PointerEvent): [number, number] {
    const r = hoja!.getBoundingClientRect();
    return [(e.clientX - r.left) / zoom, (e.clientY - r.top) / zoom];
  }

  function borrar([x, y]: [number, number]) {
    const fuera = tocados(h.trazos, x, y, 8 / zoom);
    if (fuera.size) h = { ...h, trazos: h.trazos.filter((v) => !fuera.has(v)) };
  }

  function onpointerdown(e: PointerEvent) {
    // 5 es el extremo borrador del lápiz.
    if (puntero !== null || (e.button !== 0 && e.button !== 5)) return;
    e.preventDefault();
    stage!.focus({ preventScroll: true });
    hoja!.setPointerCapture(e.pointerId);
    puntero = e.pointerId;
    const [x, y] = aHoja(e);
    if (e.pointerType === "touch") gesto = { tipo: "dedo", x: e.clientX, y: e.clientY };
    else if (grafica) gesto = { tipo: "ejes", caja: { x1: x, y1: y, x2: x, y2: y } };
    else if (herramienta === "borrador" || e.button === 5 || lapiz.borrador) {
      gesto = { tipo: "borrar", antes: h.trazos };
      borrar([x, y]);
    } else if (herramienta === "seleccion") {
      gesto = marco && x >= marco.x1 - 8 && x <= marco.x2 + 8 && y >= marco.y1 - 8 && y <= marco.y2 + 8
        ? { tipo: "mover", x, y, dx: 0, dy: 0 }
        : { tipo: "caja", caja: { x1: x, y1: y, x2: x, y2: y } };
    } else {
      if (localStorage.getItem("nuedu_lapiz")) console.debug("pointerdown", performance.now(), e.pointerType, e.pressure);
      const p = lapiz.presion || e.pressure || 0.5;
      sinPresion = lapiz.presion === null && e.pointerType !== "pen";
      const vivo = empezar([[x, y, p, 0]]);
      gesto = { tipo: "trazo", vivo, t0: e.timeStamp };
      void calcular(vivo);
    }
  }

  function entrada(g: Extract<Gesto, { tipo: "trazo" }>, e: PointerEvent, p: number): Entrada {
    const antes = g.vivo.entradas.at(-1)![3];
    return [...aHoja(e), p, Math.max((e.timeStamp - g.t0) / 1000, antes + 0.001)];
  }

  function onpointermove(e: PointerEvent) {
    const g = gesto;
    if (!g || e.pointerId !== puntero) return;
    if (g.tipo === "dedo") {
      stage!.scrollLeft -= e.clientX - g.x;
      stage!.scrollTop -= e.clientY - g.y;
      gesto = { tipo: "dedo", x: e.clientX, y: e.clientY };
      return;
    }
    const todos = e.getCoalescedEvents?.() ?? [];
    const eventos = todos.length ? todos : [e];
    if (g.tipo === "trazo") {
      for (const c of eventos) g.vivo.entradas.push(entrada(g, c, lapiz.presion || c.pressure || 0.5));
      void calcular(g.vivo);
    } else if (g.tipo === "borrar") {
      for (const c of eventos) borrar(aHoja(c));
    } else {
      const [x, y] = aHoja(e);
      gesto = g.tipo === "mover" ? { ...g, dx: x - g.x, dy: y - g.y } : { tipo: g.tipo, caja: { ...g.caja, x2: x, y2: y } };
    }
  }

  function onpointerup(e: PointerEvent) {
    const g = gesto;
    if (!g || e.pointerId !== puntero) return;
    gesto = null;
    puntero = null;
    if (g.tipo === "trazo") {
      // Al levantar la presión ya es 0: vale la del último punto.
      g.vivo.entradas.push(entrada(g, e, g.vivo.entradas.at(-1)![2]));
      g.vivo.fin = true;
      void calcular(g.vivo);
    } else if (g.tipo === "borrar") {
      if (h.trazos === g.antes) return;
      const quedan = h.trazos;
      h = { ...h, trazos: g.antes };
      aplicar(quedan);
    } else if (g.tipo === "caja") elegidos = dentro(h.trazos, g.caja);
    else if (g.tipo === "ejes") {
      const { x1, y1, x2, y2 } = g.caja;
      // Un toque sin arrastrar no borra los ejes que había.
      if (grafica && Math.abs(x2 - x1) > 20 && Math.abs(y2 - y1) > 20) {
        const marcados = { izq: Math.min(x1, x2), der: Math.max(x1, x2), arriba: Math.min(y1, y2), abajo: Math.max(y1, y2) };
        grafica = { ...grafica, ejes: { ...marcados, trazos: ejes(grafica.trazos)?.trazos } };
      }
    }
    else if (g.tipo === "mover" && (g.dx || g.dy)) {
      const cuales = elegidos;
      encolar(async () => {
        const nuevos = mover(h.trazos, cuales, g.dx, g.dy);
        const cambiados = nuevos.filter((x) => !x.d);
        const d = await tinta.contornos(cambiados.map((x) => [x.puntos, x.grosor]));
        cambiados.forEach((x, i) => (x.d = d[i]));
        aplicar(nuevos);
        elegidos = new Set(cambiados);
      });
    }
  }

  function onpointercancel(e: PointerEvent) {
    if (e.pointerId !== puntero) return;
    if (gesto?.tipo === "trazo") descartar(gesto.vivo);
    else if (gesto?.tipo === "borrar") h = { ...h, trazos: gesto.antes };
    gesto = null;
    puntero = null;
  }

  const setZoom = (z: number) => (zoom = Math.min(8, Math.max(0.25, z)));

  function onkeydown(e: KeyboardEvent) {
    // Al escribir los valores de los ejes, las teclas son del campo.
    if (e.target instanceof HTMLInputElement) return;
    const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && (k === "z" || k === "y")) paso(k === "y" || e.shiftKey ? rehacer : deshacer);
    else if (e.key === "Delete" || e.key === "Backspace") borrarElegidos();
    else if (e.key === "Escape") elegidos = new Set();
    else return;
    e.preventDefault();
  }

  function onwheel(e: WheelEvent) {
    if (!e.ctrlKey) return;
    e.preventDefault();
    setZoom(zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1));
  }

  async function resolver(recargar: boolean) {
    conflicto = false;
    if (!recargar) await cuaderno.sobrescribir();
    else if (!(await cargar(cuaderno.recargar()))) estado = "imagen";
  }
</script>

{#if estado === "imagen"}
  <ImageViewer {path} {name} {version} {actions} {fallback} />
{:else if estado === "listo"}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="viewer" {onkeydown}>
    <div class="vbar">
      {#each HERRAMIENTAS as [id, icono, nombre] (id)}
        <button class="icon-btn" class:on={herramienta === id} title={nombre} aria-label={nombre} aria-pressed={herramienta === id} onclick={() => { herramienta = id; elegidos = new Set(); grafica = null; }}><Icon name={icono} size={16} /></button>
      {/each}
      {#each COLORES as [valor, nombre] (valor)}
        <button class="icon-btn" class:on={color === valor} title={nombre} aria-label={nombre} aria-pressed={color === valor} onclick={() => (color = valor)}><span class="muestra" style:background={valor}></span></button>
      {/each}
      {#each GROSORES as [valor, nombre] (valor)}
        <button class="icon-btn" class:on={grosor === valor} title={nombre} aria-label={nombre} aria-pressed={grosor === valor} onclick={() => (grosor = valor)}><span class="punta" style:width="{valor}px" style:height="{valor}px"></span></button>
      {/each}
      <button class="icon-btn" title={t("Deshacer")} aria-label={t("Deshacer")} disabled={!h.pasado.length} onclick={() => paso(deshacer)}><Icon name="undo" size={16} /></button>
      <button class="icon-btn" title={t("Rehacer")} aria-label={t("Rehacer")} disabled={!h.futuro.length} onclick={() => paso(rehacer)}><Icon name="redo" size={16} /></button>
      {#if elegidos.size}
        <button class="icon-btn" title={t("Borrar selección")} aria-label={t("Borrar selección")} onclick={borrarElegidos}><Icon name="trash" size={16} /></button>
      {/if}
      <button class="btn" disabled={leyendo || !h.trazos.length} onclick={aTexto}>{leyendo ? t("Leyendo…") : t("Pasar a texto")}</button>
      <button class="btn" disabled={!h.trazos.length} onclick={pedirGrafica}>{t("Crear gráfica")}</button>
      {#if sinPresion}<span>{t("Sin presión del lápiz: grosor fijo")}</span>{/if}
      <span class="grow"></span>
      <button class="icon-btn" title={t("Alejar")} aria-label={t("Alejar")} onclick={() => setZoom(zoom / 1.25)}><Icon name="minus" size={16} /></button>
      <span>{Math.round(zoom * 100)} %</span>
      <button class="icon-btn" title={t("Acercar")} aria-label={t("Acercar")} onclick={() => setZoom(zoom * 1.25)}><Icon name="plus" size={16} /></button>
      {@render actions()}
    </div>
    {#if conflicto}
      <div class="vbar" role="alert">
        <span class="grow">{t("El lienzo cambió fuera de Nuedu y tus últimos cambios no están guardados.")}</span>
        <button class="btn" onclick={() => resolver(true)}>{t("Recargar del disco")}</button>
        <button class="btn" onclick={() => resolver(false)}>{t("Sobrescribir")}</button>
      </div>
    {/if}
    {#if grafica}
      <div class="vbar ejes" role="group" aria-label={t("Crear gráfica")}>
        <span class="grow" role="status">{grafica.ejes ? t("Ejes detectados; si no son esos, arrastra un rectángulo sobre la zona de la gráfica.") : t("No se ven ejes claros: arrastra un rectángulo de una punta de los ejes a la otra.")}</span>
        <label>{t("X desde")} <input type="number" step="any" bind:value={rango.xmin} /></label>
        <label>{t("hasta")} <input type="number" step="any" bind:value={rango.xmax} /></label>
        <label>{t("Y desde")} <input type="number" step="any" bind:value={rango.ymin} /></label>
        <label>{t("hasta")} <input type="number" step="any" bind:value={rango.ymax} /></label>
        <button class="btn" disabled={!grafica.ejes} onclick={crearGrafica}>{t("Crear")}</button>
        <button class="btn" onclick={() => (grafica = null)}>{t("Cancelar")}</button>
      </div>
    {/if}
    <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
    <div class="stage" role="region" aria-label={t("Lienzo")} tabindex="0" bind:this={stage} {onwheel} use:viewerFocus>
      <div class="hoja" bind:this={hoja} style:width="{tam.ancho * zoom}px" style:height="{tam.alto * zoom}px" {onpointerdown} {onpointermove} {onpointerup} {onpointercancel}>
        <svg viewBox="0 0 {tam.ancho} {tam.alto}" role="img" aria-label={name}>
          {#each h.trazos as x (x)}
            <path d={x.d} fill={x.color} transform={gesto?.tipo === "mover" && elegidos.has(x) ? `translate(${gesto.dx} ${gesto.dy})` : undefined} />
          {/each}
        </svg>
        <svg viewBox="0 0 {tam.ancho} {tam.alto}" aria-hidden="true">
          {#each vivos as v, i (i)}<path d={v.d} fill={v.color} />{/each}
          {#if grafica && (gesto?.tipo === "ejes" || grafica.ejes)}
            {@const c = gesto?.tipo === "ejes" ? gesto.caja : { x1: grafica.ejes!.izq, y1: grafica.ejes!.arriba, x2: grafica.ejes!.der, y2: grafica.ejes!.abajo }}
            <rect class="marco" x={Math.min(c.x1, c.x2)} y={Math.min(c.y1, c.y2)} width={Math.abs(c.x2 - c.x1)} height={Math.abs(c.y2 - c.y1)} />
          {/if}
          {#if gesto?.tipo === "caja"}
            <rect class="marco" x={Math.min(gesto.caja.x1, gesto.caja.x2)} y={Math.min(gesto.caja.y1, gesto.caja.y2)} width={Math.abs(gesto.caja.x2 - gesto.caja.x1)} height={Math.abs(gesto.caja.y2 - gesto.caja.y1)} />
          {:else if marco}
            <rect class="marco" x={marco.x1 - 8 + (gesto?.tipo === "mover" ? gesto.dx : 0)} y={marco.y1 - 8 + (gesto?.tipo === "mover" ? gesto.dy : 0)} width={marco.x2 - marco.x1 + 16} height={marco.y2 - marco.y1 + 16} />
          {/if}
        </svg>
      </div>
    </div>
  </div>
{/if}

<style>
  .viewer { flex: 1; min-height: 0; display: flex; flex-direction: column; }
  .stage { display: flex; padding: 16px; }
  .ejes { flex-wrap: wrap; height: auto; }
  .ejes input { width: 70px; }
  .hoja { position: relative; margin: auto; flex-shrink: 0; background: #fff; box-shadow: 0 2px 12px var(--shadow); touch-action: none; user-select: none; cursor: crosshair; }
  svg { position: absolute; inset: 0; width: 100%; height: 100%; }
  .muestra { width: 14px; height: 14px; border-radius: 50%; border: 1px solid var(--field-border); }
  .punta { border-radius: 50%; background: currentColor; }
  .marco { fill: none; stroke: #1565c0; stroke-dasharray: 5 4; vector-effect: non-scaling-stroke; }
</style>
