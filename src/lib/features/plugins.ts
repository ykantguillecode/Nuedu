import type { MenuItem } from "../menu";
import * as runtime from "../plugins/runtime.svelte";

/** Se llama al montar la app. */
export function init() {
  runtime.init();
}

/** Comandos de plugins; salen al final del menú del editor. */
export function pluginItems(): MenuItem[] {
  return runtime.items();
}
