<!-- Simulacro de examen: preparar, contestar, autoevaluar y revisar. -->
<script module lang="ts">
  import type { Pregunta, Respuesta, Resultado, ResumenExamen, TipoPregunta } from "./api/estudio";

  type Intento = {
    fase: "preparar" | "contestar" | "autoevaluar" | "revisar";
    n: number; tipos: TipoPregunta[]; minutos: number; penalizacion: number;
    preguntas: Pregunta[]; respuestas: Respuesta[];
    inicio: number; limite: number; segundos: number;
    resultado: Resultado | null; historial: ResumenExamen[];
    error: string; ocupado: boolean;
  };
  // Cambiar de pestaña destruye la vista: el intento sobrevive aquí, por id de pestaña.
  // shortcut: en memoria; cerrar la pestaña o la app a mitad pierde el intento.
  const intentos = new Map<number, Intento>();
</script>

<script lang="ts">
  import { untrack } from "svelte";
  import Select from "./Select.svelte";
  import { estudio } from "./api/estudio";
  import { ambitoDe, ambitos, cambiarAmbito, guardarTodo, html, irALinea, nombreAmbito, reloj } from "./features/estudio";
  import { locale, t, tError } from "./i18n.svelte";
  import { ws, type Tab } from "./workspace.svelte";

  let { tab }: { tab: Tab } = $props();

  const id = untrack(() => tab.id);
  const previo = intentos.get(id);
  let s = $state<Intento>(previo ?? {
    fase: "preparar", n: 10, tipos: ["Test", "VerdaderoFalso", "Corta"], minutos: 15, penalizacion: 0,
    preguntas: [], respuestas: [], inicio: 0, limite: 0, segundos: 0,
    resultado: null, historial: [], error: "", ocupado: false,
  });
  intentos.set(id, untrack(() => s));
  if (!previo) void leerHistorial();

  const TIPOS: { v: TipoPregunta; texto: () => string }[] = [
    { v: "Test", texto: () => t("Tipo test") },
    { v: "VerdaderoFalso", texto: () => t("Verdadero o falso") },
    { v: "Corta", texto: () => t("Respuesta corta") },
    { v: "Desarrollo", texto: () => t("Desarrollo") },
  ];
  const letra = (i: number) => String.fromCharCode(97 + i);

  let ahora = $state(Date.now());
  const quedan = $derived(s.limite ? Math.max(0, Math.ceil((s.limite - ahora) / 1000)) : 0);
  const contestadas = $derived(s.respuestas.filter((r) => r.opcion !== null || r.texto.trim()).length);
  const abiertas = (p: Pregunta) => p.tipo === "Corta" || p.tipo === "Desarrollo";

  // Entrega automática; si la pestaña no estaba a la vista, al volver.
  $effect(() => {
    if (s.fase !== "contestar" || !s.limite) return;
    const mirar = () => {
      ahora = Date.now();
      if (Date.now() >= s.limite) untrack(entregar);
    };
    mirar();
    const timer = setInterval(mirar, 500);
    return () => clearInterval(timer);
  });

  async function accion(fn: () => Promise<void>) {
    if (s.ocupado) return;
    s.ocupado = true;
    s.error = "";
    try { await fn(); } catch (e) { s.error = tError(e); }
    s.ocupado = false;
  }

  function leerHistorial() {
    return accion(async () => { s.historial = await estudio.examHistory(); });
  }

  function empezar(e: SubmitEvent) {
    e.preventDefault();
    if (!s.tipos.length) return void (s.error = t("Elige al menos un tipo de pregunta."));
    void accion(async () => {
      await guardarTodo();
      const preguntas = await estudio.examBuild(ambitoDe(tab), {
        n: Math.max(1, Math.round(s.n) || 1), tipos: [...s.tipos], semilla: Math.floor(Math.random() * 2 ** 32),
      });
      if (!preguntas.length) throw t("No hay tarjetas en este ámbito para hacer un examen.");
      s.preguntas = preguntas;
      s.respuestas = preguntas.map(() => ({ opcion: null, texto: "", puntos: null }));
      s.inicio = ahora = Date.now();
      s.limite = s.minutos > 0 ? s.inicio + s.minutos * 60_000 : 0;
      s.resultado = null;
      s.fase = "contestar";
    });
  }

  function entregar() {
    if (s.fase !== "contestar") return;
    const fin = s.limite ? Math.min(Date.now(), s.limite) : Date.now();
    s.segundos = Math.round((fin - s.inicio) / 1000);
    s.fase = "autoevaluar";
    if (!s.preguntas.some((p, i) => abiertas(p) && s.respuestas[i].texto.trim())) void corregir();
  }

  async function pedirEntrega(e: SubmitEvent) {
    e.preventDefault();
    const faltan = s.preguntas.length - contestadas;
    if (faltan && !(await ws.confirm(t("Preguntas sin contestar: {n}. ¿Entregar?", { n: faltan }), t("Entregar")))) return;
    entregar();
  }

  function corregir() {
    return accion(async () => {
      s.resultado = await estudio.examFinish(
        ambitoDe(tab), $state.snapshot(s.preguntas), $state.snapshot(s.respuestas), s.penalizacion, s.segundos,
      );
      s.fase = "revisar";
      s.historial = await estudio.examHistory().catch(() => s.historial);
    });
  }

  function otro() {
    s.fase = "preparar";
    s.error = "";
  }

  function ambito(valor: string) {
    cambiarAmbito(tab, "examen", valor);
  }

  const num = (x: number) => x.toLocaleString(locale(), { maximumFractionDigits: 2 });
  const elegida = (p: Pregunta, r: Respuesta) =>
    p.tipo === "Test" ? (r.opcion === null ? "" : p.opciones[r.opcion])
    : p.tipo === "VerdaderoFalso" ? (r.opcion === null ? "" : r.opcion === 0 ? t("Verdadero") : t("Falso"))
    : r.texto.trim();
  const solucion = (p: Pregunta) =>
    p.tipo === "VerdaderoFalso" ? `${p.correcta === 0 ? t("Verdadero") : t("Falso")}\n${p.respuesta}` : p.respuesta;
</script>

{#snippet enunciado(p: Pregunta, i: number)}
  <span class="num">{i + 1}.</span> <span class="texto">{@html html(p.enunciado)}</span>
{/snippet}

<section class="vista" aria-label={tab.name}>
  {#if s.error}<p class="error" role="alert">{s.error}</p>{/if}

  {#if s.fase === "preparar"}
    <h1>{t("Simular examen")}</h1>
    <!-- Fuera del formulario: los botones de Select lo enviarían. -->
    <div class="campo ambito"><span>{t("Ámbito")}</span><Select value={tab.path.slice("examen:".length)} label={t("Ámbito")} options={ambitos(ambitoDe(tab))} onchange={ambito} /></div>
    <form class="caja" onsubmit={empezar}>
      <label class="campo">{t("Preguntas")}<input type="number" min="1" max="100" required bind:value={s.n} /></label>
      <label class="campo">{t("Minutos (0 = sin límite)")}<input type="number" min="0" max="600" required bind:value={s.minutos} /></label>
      <fieldset>
        <legend>{t("Tipos de pregunta")}</legend>
        {#each TIPOS as tipo (tipo.v)}
          <label><input type="checkbox" value={tipo.v} bind:group={s.tipos} />{tipo.texto()}</label>
        {/each}
      </fieldset>
      <fieldset>
        <legend>{t("Cada fallo en test y verdadero o falso resta")}</legend>
        {#each [{ v: 0, texto: "0" }, { v: 1 / 3, texto: "1/3" }, { v: 0.5, texto: "1/2" }] as o (o.texto)}
          <label><input type="radio" name="penalizacion-{id}" value={o.v} bind:group={s.penalizacion} />{o.texto}</label>
        {/each}
      </fieldset>
      <button class="btn primary" type="submit" disabled={s.ocupado}>{t("Empezar")}</button>
    </form>

    {#if s.historial.length}
      <h2>{t("Exámenes anteriores")}</h2>
      <table>
        <thead><tr><th>{t("Fecha")}</th><th>{t("Ámbito")}</th><th>{t("Preguntas")}</th><th>{t("Tiempo")}</th><th>{t("Nota sobre 10")}</th></tr></thead>
        <tbody>
          {#each s.historial.slice(-10).reverse() as h}
            <tr><td>{new Date(h.fecha * 1000).toLocaleDateString(locale())}</td><td>{nombreAmbito(h.ambito)}</td><td>{h.preguntas}</td><td>{reloj(h.segundos)}</td><td>{num(h.nota)}</td></tr>
          {/each}
        </tbody>
      </table>
    {/if}
  {:else if s.fase === "contestar"}
    <div class="barra">
      <span role="status">{t("{n} de {total} contestadas", { n: contestadas, total: s.preguntas.length })}</span>
      {#if s.limite}<span class="reloj" class:poco={quedan <= 60} role="timer" aria-label={t("Tiempo restante")}>{reloj(quedan)}</span>{/if}
    </div>
    <form onsubmit={pedirEntrega}>
      {#each s.preguntas as p, i}
        <fieldset class="caja">
          <legend class="oculto">{t("Pregunta {n}", { n: i + 1 })}</legend>
          <div class="pregunta">{@render enunciado(p, i)}</div>
          {#if p.tipo === "Test"}
            {#each p.opciones as o, j}
              <label class="opcion"><input type="radio" name="p{id}-{i}" value={j} bind:group={s.respuestas[i].opcion} /><span>{letra(j)})</span><span class="texto">{@html html(o)}</span></label>
            {/each}
          {:else if p.tipo === "VerdaderoFalso"}
            <div class="propuesta texto">{@html html(p.opciones[0])}</div>
            <label class="opcion"><input type="radio" name="p{id}-{i}" value={0} bind:group={s.respuestas[i].opcion} />{t("Verdadero")}</label>
            <label class="opcion"><input type="radio" name="p{id}-{i}" value={1} bind:group={s.respuestas[i].opcion} />{t("Falso")}</label>
          {:else if p.tipo === "Corta"}
            <input type="text" autocomplete="off" aria-label={t("Tu respuesta")} bind:value={s.respuestas[i].texto} />
          {:else}
            <textarea rows="5" aria-label={t("Tu respuesta")} bind:value={s.respuestas[i].texto}></textarea>
          {/if}
        </fieldset>
      {/each}
      <div class="botones">
        <button class="btn primary" type="submit">{t("Entregar")}</button>
        <button class="btn" type="button" onclick={async () => (await ws.confirm(t("¿Abandonar el examen? No se guardará."), t("Abandonar"))) && otro()}>{t("Abandonar")}</button>
      </div>
    </form>
  {:else if s.fase === "autoevaluar"}
    <h1>{t("Corrige tus respuestas")}</h1>
    {#each s.preguntas as p, i}
      {#if abiertas(p) && s.respuestas[i].texto.trim()}
        <fieldset class="caja">
          <legend class="oculto">{t("Pregunta {n}", { n: i + 1 })}</legend>
          <div class="pregunta">{@render enunciado(p, i)}</div>
          <p class="etiqueta">{t("Tu respuesta")}</p>
          <div class="texto">{s.respuestas[i].texto}</div>
          <p class="etiqueta">{t("Respuesta esperada")}</p>
          <div class="texto">{@html html(p.respuesta)}</div>
          <div class="botones izq">
            {#if p.tipo === "Corta"}
              <label><input type="checkbox" checked={s.respuestas[i].puntos === 1} onchange={(e) => (s.respuestas[i].puntos = e.currentTarget.checked ? 1 : null)} />{t("Darla por buena aunque no coincida")}</label>
            {:else}
              {#each [{ v: 0, texto: "0" }, { v: 0.5, texto: "½" }, { v: 1, texto: "1" }] as o (o.texto)}
                <label><input type="radio" name="a{id}-{i}" value={o.v} bind:group={s.respuestas[i].puntos} />{t("Puntos: {n}", { n: o.texto })}</label>
              {/each}
            {/if}
          </div>
        </fieldset>
      {/if}
    {/each}
    <div class="botones"><button class="btn primary" disabled={s.ocupado} onclick={corregir}>{t("Calcular nota")}</button></div>
  {:else if s.resultado}
    <h1 role="status">{t("Nota: {nota} sobre 10", { nota: num(s.resultado.nota) })}</h1>
    <p class="muted">{t("Tiempo empleado: {tiempo}", { tiempo: reloj(s.segundos) })}</p>
    {#if s.resultado.aviso}<p class="error" role="alert">{t("No se guardó en el historial: {error}", { error: tError(s.resultado.aviso) })}</p>{/if}
    {#each s.preguntas as p, i}
      {@const puntos = s.resultado.puntos[i]}
      <article class="caja revision" class:bien={puntos === 1} class:mal={puntos <= 0}>
        <div class="pregunta">{@render enunciado(p, i)}</div>
        {#if p.tipo === "VerdaderoFalso"}<div class="propuesta texto">{@html html(p.opciones[0])}</div>{/if}
        <p class="etiqueta">{t("Tu respuesta")} · {t("Puntos: {n}", { n: num(puntos) })}</p>
        <div class="texto">{#if elegida(p, s.respuestas[i])}{@html html(elegida(p, s.respuestas[i]))}{:else}<span class="muted">{t("Sin contestar")}</span>{/if}</div>
        <p class="etiqueta">{t("Respuesta correcta")}</p>
        <div class="texto">{@html html(solucion(p))}</div>
        <button class="link" onclick={() => irALinea(p.nota, p.linea)}>{t("Abrir la nota por esta línea")}</button>
      </article>
    {/each}
    <div class="botones"><button class="btn primary" onclick={otro}>{t("Nuevo examen")}</button></div>
  {/if}
</section>

<style>
  .vista { height: 100%; overflow: auto; box-sizing: border-box; max-width: 760px; margin: 0 auto; padding: 24px clamp(16px, 4vw, 36px) 48px; }
  h1 { margin: 0 0 14px; font-size: 24px; color: var(--strong); font-weight: 650; }
  h2 { font-size: 12px; letter-spacing: .06em; text-transform: uppercase; color: var(--muted); margin: 28px 0 10px; font-weight: 600; }
  .muted { color: var(--muted); font-size: 13px; }
  .error { color: var(--danger-text); font-size: 13px; }
  .caja { background: var(--side); border: 1px solid var(--border); border-radius: 10px; padding: 16px 18px; margin: 0 0 12px; min-width: 0; display: flex; flex-direction: column; gap: 10px; }
  .campo { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: var(--muted); max-width: 280px; }
  fieldset:not(.caja) { border: 0; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 6px 16px; }
  fieldset:not(.caja) legend { font-size: 12px; color: var(--muted); margin-bottom: 6px; }
  label { display: flex; align-items: center; gap: 6px; font-size: 13px; cursor: pointer; }
  .ambito { margin-bottom: 10px; }
  .campo:is(label) { align-items: stretch; cursor: default; }
  input[type="number"], input[type="text"], textarea { min-width: 0; box-sizing: border-box; border: 1px solid var(--field-border); border-radius: 6px; padding: 6px 8px; font-size: 14px; }
  textarea { resize: vertical; }
  input { accent-color: var(--accent); }
  input:focus-visible, textarea:focus-visible { outline: 2px solid var(--accent); }
  .caja > .btn { align-self: flex-start; }
  .opcion { align-items: baseline; }
  .texto { white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.5; }
  .pregunta { color: var(--strong); font-size: 15px; }
  .num { font-weight: 650; }
  .propuesta { border-left: 3px solid var(--line); padding-left: 12px; }
  .etiqueta { margin: 0; font-size: 12px; color: var(--muted); }
  .oculto { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .barra { position: sticky; top: -24px; z-index: 1; display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 8px 0; margin-bottom: 8px; background: var(--pane); border-bottom: 1px solid var(--border); font-size: 13px; color: var(--muted); }
  .reloj { font-size: 20px; font-variant-numeric: tabular-nums; color: var(--strong); }
  .reloj.poco { color: var(--danger-text); }
  .botones { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px 16px; margin-top: 6px; }
  .botones.izq { justify-content: flex-start; }
  .revision { border-left: 4px solid var(--star); }
  .revision.bien { border-left-color: var(--map-3); }
  .revision.mal { border-left-color: var(--map-5); }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { text-align: left; padding: 6px 8px; border-bottom: 1px solid var(--border); }
  th { color: var(--muted); font-weight: 600; font-size: 12px; }
  .link { align-self: flex-start; background: none; border: 0; padding: 2px 0; font-size: 12px; color: var(--muted); cursor: pointer; }
  .link:hover { color: var(--strong); text-decoration: underline; }
</style>
