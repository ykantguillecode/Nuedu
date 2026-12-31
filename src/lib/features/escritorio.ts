import { t } from "../i18n.svelte";
import { ws } from "../workspace.svelte";

export function guardarSeleccion(texto: string) {
  ws.status = t("No implementado");
}

/** Se llama al montar la app: aquí se vacía la cola de entradas. */
export function init() {}
