<script lang="ts">
  import { api, type SubjectConfig } from "./api";
  import { ws, findNode, collectNotes, countNotes } from "./workspace.svelte";
  import Select from "./Select.svelte";

  let { dir }: { dir: string } = $props();

  const empty = (): SubjectConfig => ({
    profesor: "", creditos: "", cuatrimestre: "", color: "#0078d4", descripcion: "", examenes: {},
  });
  let cfg = $state<SubjectConfig>(empty());
  let loaded = false;
  let timer: ReturnType<typeof setTimeout>;

  const node = $derived(findNode(ws.tree, dir));
  const parciales = $derived((node?.children ?? []).filter((c) => c.is_dir));
  const loose = $derived((node?.children ?? []).filter((c) => !c.is_dir));
  const recent = $derived(
    node ? collectNotes(node).sort((a, b) => b.modified - a.modified).slice(0, 6) : []
  );
  const title = $derived(node?.name ?? dir.split("/").pop() ?? "Asignatura");

  const fields = [
    { key: "profesor", label: "Profesor/a", placeholder: "Nombre" },
    { key: "creditos", label: "Créditos", placeholder: "6 ECTS" },
    { key: "cuatrimestre", label: "Cuatrimestre", placeholder: "1.º cuatrimestre" },
  ] as const;

  $effect(() => {
    const d = dir;
    loaded = false;
    api.metaRead(d, "subject.json")
      .then((raw) => { cfg = { ...empty(), ...(raw ? JSON.parse(raw) : {}) }; loaded = true; })
      .catch(() => { cfg = empty(); loaded = true; });
  });

  function save() {
    if (!loaded) return;
    clearTimeout(timer);
    const json = JSON.stringify(cfg, null, 2);
    timer = setTimeout(() => api.metaWrite(dir, "subject.json", json).catch(() => {}), 400);
  }

  function daysLeft(iso?: string): number | null {
    if (!iso) return null;
    return Math.ceil((new Date(iso + "T00:00:00").getTime() - Date.now()) / 86400000);
  }
  function countdown(iso?: string) {
    const d = daysLeft(iso);
    if (d === null) return "";
    if (d > 1) return `Faltan ${d} días`;
    if (d === 1) return "Mañana";
    if (d === 0) return "Hoy";
    return "Pasado";
  }

  const nextExam = $derived.by(() => {
    const upcoming = Object.entries(cfg.examenes)
      .map(([name, date]) => ({ name, date, d: daysLeft(date) }))
      .filter((x) => x.d !== null && x.d >= 0)
      .sort((a, b) => (a.d as number) - (b.d as number));
    return upcoming[0] ?? null;
  });
</script>

<div class="home" style:--subj={cfg.color}>
  <header>
    <div>
      <h1>{title}</h1>
      {#if nextExam}
        <p class="next">Próximo examen: <b>{nextExam.name}</b> · {nextExam.date} · {countdown(nextExam.date)}</p>
      {:else}
        <p class="next muted">Sin exámenes programados</p>
      {/if}
    </div>
    <div class="quick">
      <button onclick={() => node && ws.newDir(node)}>+ Parcial</button>
      <button onclick={() => ws.newNote(dir)}>+ Nota</button>
      <button onclick={() => ws.importPdf(dir)}>Importar PDF</button>
    </div>
  </header>

  <section class="card info">
    {#each fields as f (f.key)}
      <label>{f.label}
        <input
          value={cfg[f.key]}
          placeholder={f.placeholder}
          oninput={(e) => { cfg[f.key] = e.currentTarget.value; save(); }}
        />
      </label>
    {/each}
    <label>Color
      <input type="color" value={cfg.color} oninput={(e) => { cfg.color = e.currentTarget.value; save(); }} />
    </label>
    <label class="wide">Descripción y objetivos
      <textarea
        rows="3"
        value={cfg.descripcion}
        placeholder="Temario, criterios de evaluación, enlaces útiles…"
        oninput={(e) => { cfg.descripcion = e.currentTarget.value; save(); }}
      ></textarea>
    </label>
  </section>

  <h2>Parciales</h2>
  {#if parciales.length === 0}
    <p class="muted">Aún no hay parciales. Crea uno con «+ Parcial».</p>
  {/if}
  <div class="grid">
    {#each parciales as p (p.path)}
      <section class="card parcial" data-dropdir={p.path} class:drop={ws.dropTarget === p.path}>
        <div class="ph">
          <h3>{p.name}</h3>
          <span class="badge">{countNotes(p)} notas</span>
        </div>
        <label class="date">Fecha del examen
          <input
            type="date"
            value={cfg.examenes[p.name] ?? ""}
            onchange={(e) => { cfg.examenes[p.name] = e.currentTarget.value; save(); }}
          />
        </label>
        {#if cfg.examenes[p.name]}<p class="cd">{countdown(cfg.examenes[p.name])}</p>{/if}
        <ul>
          {#each collectNotes(p) as n (n.path)}
            <li><button onclick={() => ws.open(n.path)}>{n.name.replace(/\.md$/, "")}</button></li>
          {:else}
            <li class="muted">Sin notas</li>
          {/each}
        </ul>
        <div class="row">
          <button onclick={() => ws.newNote(p.path)}>+ Nota</button>
          <button onclick={() => ws.importPdf(p.path)}>Importar PDF</button>
        </div>
      </section>
    {/each}
  </div>

    {#if loose.length}
    <h2>Notas sueltas</h2>
    <ul class="plain">
      {#each loose as n (n.path)}
        <li>
          <button onclick={() => ws.open(n.path)}>{n.name.replace(/\.md$/, "")}</button>
          {#if parciales.length}
            <span class="assign">
              <Select
                value=""
                label="Asignar a parcial…"
                options={parciales.map((p) => ({ value: p.path, label: p.name }))}
                onchange={(v) => ws.moveEntry(n.path, v)}
              />
            </span>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}

  <h2>Recientes</h2>
  <ul class="plain">
    {#each recent as n (n.path)}
      <li>
        <button onclick={() => ws.open(n.path)}>{n.name.replace(/\.md$/, "")}</button>
        <span class="muted">{new Date(n.modified * 1000).toLocaleDateString("es-ES")}</span>
      </li>
    {:else}
      <li class="muted">Todavía no hay notas</li>
    {/each}
  </ul>
</div>

<style>
  .home { height: 100%; overflow: auto; padding: 28px 36px 48px; max-width: 1000px; margin: 0 auto; box-sizing: border-box; }
  header { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; border-left: 4px solid var(--subj); padding-left: 16px; margin-bottom: 20px; }
  h1 { margin: 0; font-size: 28px; color: #fff; font-weight: 650; }
  h2 { font-size: 13px; letter-spacing: .06em; text-transform: uppercase; color: var(--muted); margin: 28px 0 10px; font-weight: 600; }
  h3 { margin: 0; font-size: 15px; color: #fff; }
  .next { margin: 6px 0 0; font-size: 13px; }
  .muted { color: var(--muted); font-size: 13px; }
  .quick { display: flex; gap: 6px; flex-wrap: wrap; }
  button { cursor: pointer; }
  .quick button, .row button { background: #26292d; border: 1px solid var(--border); border-radius: 6px; padding: 4px 10px; font-size: 12px; }
  .quick button:hover, .row button:hover { background: #33373c; }
  .card { background: var(--side); border: 1px solid var(--border); border-radius: 10px; padding: 14px 16px; }
  .info { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 12px; }
  label { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: var(--muted); }
  .wide { grid-column: 1 / -1; }
  input, textarea { background: var(--pane); border: 1px solid var(--border); border-radius: 6px; color: var(--text); padding: 6px 8px; font: inherit; font-size: 13px; }
  input[type="color"] { padding: 0; height: 30px; width: 60px; }
  textarea { resize: vertical; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(290px, 1fr)); gap: 12px; }
  .parcial { display: flex; flex-direction: column; gap: 10px; border-top: 3px solid var(--subj); }
  .ph { display: flex; justify-content: space-between; align-items: center; }
  .badge { font-size: 11px; background: #26292d; border-radius: 10px; padding: 2px 8px; color: var(--muted); }
  .cd { margin: 0; font-size: 12px; color: var(--subj); }
  .parcial ul, .plain { list-style: none; margin: 0; padding: 0; }
  .parcial li button, .plain li button { background: none; border: 0; color: var(--text); padding: 3px 0; font-size: 13px; text-align: left; }
  .parcial li button:hover, .plain li button:hover { color: #fff; text-decoration: underline; }
  .plain li { display: flex; gap: 12px; align-items: baseline; }
  .row { display: flex; gap: 6px; margin-top: auto; }
  .parcial.drop { outline: 2px dashed var(--subj); outline-offset: -2px; }
  .assign { width: 190px; }
</style>