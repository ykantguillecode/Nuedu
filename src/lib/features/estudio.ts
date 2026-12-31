import { t } from "../i18n.svelte";
import { ws } from "../workspace.svelte";
import type { Ambito } from "../api/estudio";

export function repasar(ambito: Ambito, nombre: string) {
  ws.status = t("No implementado");
}

export function examinar(ambito: Ambito, nombre: string) {
  ws.status = t("No implementado");
}
