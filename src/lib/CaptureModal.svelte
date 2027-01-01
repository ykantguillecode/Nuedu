<script lang="ts">
  // Guardar un texto (selección, enlace, OCR o lienzo): nota nueva o añadido a la nota abierta.
  import { api, type Node } from "./api";
  import { editFm } from "./frontmatter";
  import { t, tError } from "./i18n.svelte";
  import { relativeSrc } from "./images";
  import Select from "./Select.svelte";
  import { sanitizeName, ws } from "./workspace.svelte";

  let el: HTMLDialogElement;
  let titulo = $state("");
  let texto = $state("");
  let dir = $state("");
  let asignatura = $state("");
  let busy = $state(false);
  let error = $state("");

  const folders = $derived.by(() => {
    const walk = (nodes: Node[], depth: number): { value: string; label: string }[] =>
      nodes.filter((n) => n.is_dir).flatMap((n) => [
        { value: n.path, label: "\u00a0\u00a0".repeat(depth) + n.name },
        ...walk(n.children, depth + 1),
      ]);
    return [{ value: ws.vaultRoot ?? "", label: t("(Carpeta raíz)") }, ...walk(ws.tree, 1)];
  });
  const materias = $derived([
    { value: "", label: t("Según la carpeta") },
    ...ws.subjects.map((s) => ({ value: s.nombre, label: s.nombre })),
  ]);
  /** La nota activa o, desde un visor, la última que lo fue. */
  const abierta = $derived.by(() => {
    const tab = ws.active?.kind === "note" ? ws.active : ws.lastNoteId === null ? undefined : ws.byId(ws.lastNoteId);
    return tab?.kind === "note" ? tab : undefined;
  });

  $effect(() => {
    const c = ws.capture;
    if (c && !el.open) {
      titulo = c.titulo;
      texto = c.texto;
      dir = ws.targetDir ?? "";
      asignatura = "";
      error = "";
      busy = false;
      el.showModal();
    } else if (!c && el.open) {
      el.close();
    }
  });

  const close = () => (ws.capture = null);
  /** `nota` es la ruta donde va: de ella depende el enlace al lienzo. */
  const cuerpo = (nota: string) =>
    texto.trim() +
    (ws.capture?.fuente ? `\n\n${t("Fuente")}: <${ws.capture.fuente}>` : "") +
    (ws.capture?.lienzo ? `\n\n![](${relativeSrc(nota, ws.capture.lienzo)})` : "");

  async function create() {
    if (busy) return;
    busy = true;
    try {
      const title = sanitizeName(titulo) || t("Nota");
      const fm = asignatura ? editFm("", "asignatura", asignatura)?.insert : undefined;
      const path = await api.noteAdd(dir, title, `${fm ? `${fm}\n` : ""}# ${title}\n\n${cuerpo(`${dir}/nota.md`)}\n`);
      close();
      await ws.refresh();
      ws.expanded[dir] = true;
      await ws.open(path);
    } catch (e) {
      error = tError(e);
      busy = false;
    }
  }

  async function append() {
    const tab = abierta;
    if (!tab || busy) return;
    const add = `\n\n${cuerpo(tab.path)}\n`;
    close();
    const view = tab.id === ws.activeId ? ws.view : null;
    if (view) {
      view.dispatch({ changes: { from: view.state.doc.length, insert: add } });
    } else {
      ws.editorStates.delete(tab.id);
      ws.setContent(tab.id, tab.content.replace(/\r\n/g, "\n") + add);
    }
    if (await ws.saveNow(tab.id)) ws.status = t("Añadido a «{nombre}»", { nombre: tab.name });
  }
</script>

<dialog bind:this={el} aria-labelledby="capture-title" oncancel={(e) => { e.preventDefault(); close(); }}>
  {#if ws.capture}
    <h3 id="capture-title">{t("Guardar texto")}</h3>
    {#if ws.capture.aviso}<p class="aviso">{ws.capture.aviso}</p>{/if}
    {#if ws.capture.fuente}<p class="fuente">{t("Fuente")}: {ws.capture.fuente}</p>{/if}
    <input bind:value={titulo} aria-label={t("Título")} placeholder={t("Título")} autocomplete="off" />
    <textarea bind:value={texto} aria-label={t("Texto")} rows="10"></textarea>
    <div class="fields">
      <span>{t("Carpeta")}</span>
      <Select label={t("Carpeta")} value={dir} options={folders} onchange={(v) => (dir = v)} />
      {#if ws.config?.funciones.asignaturas !== false && ws.subjects.length}
        <span>{t("Asignatura")}</span>
        <Select label={t("Asignatura")} value={asignatura} options={materias} onchange={(v) => (asignatura = v)} />
      {/if}
    </div>
    {#if error}<p class="error" role="alert">{error}</p>{/if}
    <div class="btns">
      <button class="btn" onclick={close}>{t("Cancelar")}</button>
      {#if abierta}
        <button class="btn" disabled={busy || !texto.trim()} onclick={append}>{t("Añadir a «{nombre}»", { nombre: abierta.name })}</button>
      {/if}
      <button class="btn primary" disabled={busy || !texto.trim()} onclick={create}>{t("Crear nota")}</button>
    </div>
  {/if}
</dialog>

<style>
  dialog { width: min(520px, calc(100vw - 32px)); max-height: calc(100vh - 32px); box-sizing: border-box; background: var(--side); color: var(--text); border: 1px solid var(--border); border-radius: 12px; padding: 18px 20px; box-shadow: 0 12px 40px var(--shadow); }
  dialog::backdrop { background: var(--backdrop); }
  h3 { margin: 0 0 10px; font-size: 15px; color: var(--strong); }
  input, textarea { display: block; width: 100%; box-sizing: border-box; margin-top: 8px; background: var(--pane); border: 1px solid var(--field-border); border-radius: 7px; color: var(--strong); padding: 6px 10px; font: inherit; font-size: 13px; }
  textarea { resize: vertical; line-height: 1.5; }
  input:focus, textarea:focus { outline: none; border-color: var(--accent); }
  p { margin: 8px 0 0; font-size: 12px; color: var(--muted); line-height: 1.5; }
  .fuente { overflow-wrap: anywhere; }
  .aviso { white-space: pre-line; overflow-wrap: anywhere; }
  .error { color: var(--danger); }
  .fields { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; gap: 6px 14px; margin-top: 12px; font-size: 13px; }
  .btns { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; margin-top: 16px; }
  .btns .btn { display: block; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
</style>
