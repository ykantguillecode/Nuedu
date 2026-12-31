<!-- Ajustes > Plugins: instalar, activar (aceptando permisos) y desinstalar. -->
<script lang="ts">
  import { onMount } from "svelte";
  import { api } from "./api";
  import { plugins, type Plugin } from "./api/plugins";
  import { t, tError } from "./i18n.svelte";
  import Icon from "./Icon.svelte";
  import { reload } from "./plugins/runtime.svelte";
  import { ws } from "./workspace.svelte";

  let list = $state<Plugin[]>([]);
  let error = $state("");

  const names = $derived<Record<string, string>>({
    "nota.leer": t("leer la nota abierta"),
    "nota.escribir": t("modificar la nota abierta"),
    "boveda.leer": t("leer todas las notas"),
    "boveda.escribir": t("crear notas"),
  });
  const perms = (p: Plugin) => p.permisos.map((x) => names[x] ?? x).join(", ") || t("ninguno");

  async function run(fn: () => Promise<unknown>) {
    error = "";
    try {
      await fn();
    } catch (e) {
      error = tError(e);
    }
    await reload();
    list = await plugins.pluginsList().catch((e) => ((error = tError(e)), []));
  }

  async function install() {
    const dir = await api.pickFolder();
    if (dir) await run(() => plugins.pluginInstall(dir));
  }

  async function toggle(p: Plugin, input: HTMLInputElement) {
    const on = input.checked;
    const accepted = !on || (await ws.confirm(t("«{nombre}» pide estos permisos: {permisos}. ¿Activarlo?", { nombre: p.nombre, permisos: perms(p) }), t("Activar")));
    if (accepted) await run(() => plugins.pluginSet(p.id, on, $state.snapshot(p.permisos)));
    // Con safe mode o un error sigue como estaba.
    input.checked = list.find((x) => x.id === p.id)?.activo ?? false;
  }

  async function remove(p: Plugin) {
    if (await ws.confirm(t("¿Desinstalar «{nombre}»? Se borran también sus datos.", { nombre: p.nombre }), t("Desinstalar"))) {
      await run(() => plugins.pluginRemove(p.id));
    }
  }

  onMount(() => void run(async () => {}));
</script>

<p>{t("Un plugin es código de terceros: instala solo los que conozcas. Funcionan aislados, sin red y con los permisos que aceptes.")}</p>
{#if error}<p class="error" role="alert">{error}</p>{/if}
<ul>
  {#each list as p (p.id)}
    <li>
      <label>
        <input type="checkbox" checked={p.activo} onchange={(e) => toggle(p, e.currentTarget)} />
        <span><b>{p.nombre}</b> {p.version}<small>{t("Permisos: {permisos}", { permisos: perms(p) })}</small></span>
      </label>
      <button class="icon-btn" title={t("Desinstalar")} aria-label={t("Desinstalar «{nombre}»", { nombre: p.nombre })} onclick={() => remove(p)}><Icon name="trash" size={16} /></button>
    </li>
  {/each}
</ul>
<button class="btn" onclick={install}><Icon name="plus" size={14} />{t("Instalar desde carpeta…")}</button>

<style>
  p { margin: 0 0 12px; font-size: 13px; color: var(--muted); line-height: 1.5; }
  .error { color: var(--danger-text); }
  ul { list-style: none; margin: 0 0 10px; padding: 0; display: flex; flex-direction: column; gap: 6px; }
  li { display: flex; align-items: center; gap: 8px; padding: 8px 12px; background: var(--pane); border: 1px solid var(--border); border-radius: 9px; }
  label { flex: 1; min-width: 0; display: flex; align-items: center; gap: 12px; font-size: 13px; cursor: pointer; }
  label span { overflow-wrap: anywhere; }
  small { display: block; color: var(--muted); font-size: 12px; }
  input { width: 16px; height: 16px; accent-color: var(--accent); }
</style>
