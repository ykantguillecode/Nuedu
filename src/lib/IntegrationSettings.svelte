<script lang="ts">
  // Menús y atajos del sistema: cada uno se instala o se quita al marcarlo.
  import { onMount } from "svelte";
  import { escritorio, type Integracion } from "./api/escritorio";
  import { t, tError } from "./i18n.svelte";

  const NOMBRES = $derived<Record<string, [string, string]>>({
    menu: [t("Lanzador y enlaces"), t("Abrir notas .md, enlaces nuedu:// y acciones para guardar y capturar texto")],
    dolphin: ["Dolphin", t("«Guardar en Nuedu» en el menú de los archivos")],
    nautilus: ["Nautilus", t("«Guardar en Nuedu» en el menú de los archivos")],
    nemo: ["Nemo", t("«Guardar en Nuedu» en el menú de los archivos")],
    krunner: ["KRunner", t("Buscar notas desde KRunner; se ve tras reiniciarlo o volver a iniciar sesión")],
    explorador: [t("Explorador de archivos"), t("«Guardar en Nuedu» en el menú de los archivos")],
    atajo: [t("Atajo global"), t("Ctrl/Cmd+Alt+Mayús+N guarda el texto copiado")],
  });

  let lista = $state<Integracion[]>([]);
  let error = $state("");

  const cargar = async () => (lista = await escritorio.integracionEstado());
  onMount(() => void cargar().catch((e) => (error = tError(e))));

  async function cambiar(id: string, activa: boolean) {
    error = "";
    try {
      await escritorio.integracionSet(id, activa);
    } catch (e) {
      error = tError(e);
    }
    await cargar().catch((e) => (error = tError(e)));
  }
</script>

<p>{t("Nada se instala hasta que lo marques, y al desmarcarlo se quita.")}</p>
<ul>
  {#each lista.filter((i) => i.disponible) as i (i.id)}
    <li>
      <label>
        <span><b>{NOMBRES[i.id]?.[0] ?? i.id}</b><small>{NOMBRES[i.id]?.[1]}</small></span>
        <input type="checkbox" checked={i.instalada} onchange={(e) => cambiar(i.id, e.currentTarget.checked)} />
      </label>
    </li>
  {/each}
</ul>
{#if lista.some((i) => i.id === "menu")}
  <p>{t("Para un atajo de teclado, asigna en los ajustes de tu escritorio la orden «nuedu --guardar-seleccion».")}</p>
{/if}
{#if error}<p class="error" role="alert">{error}</p>{/if}

<style>
  p { margin: 0 0 12px; font-size: 13px; color: var(--muted); line-height: 1.5; }
  ul { list-style: none; margin: 0 0 12px; padding: 0; display: flex; flex-direction: column; gap: 6px; }
  label { display: flex; align-items: center; gap: 12px; padding: 8px 12px; background: var(--pane); border: 1px solid var(--border); border-radius: 9px; cursor: pointer; font-size: 13px; }
  label span { flex: 1; display: flex; flex-direction: column; }
  small { color: var(--muted); font-size: 12px; }
  input { width: 16px; height: 16px; accent-color: var(--accent); }
  .error { color: var(--danger); }
</style>
