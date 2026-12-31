import { ocr } from "../api/ocr";
import { t, tError } from "../i18n.svelte";
import { ws } from "../workspace.svelte";

export async function capturar() {
  try {
    const leido = await ocr.ocrCapture();
    if (!leido) return;
    if (!leido.texto) {
      ws.status = leido.aviso ? tError(leido.aviso) : t("No se encontró texto en la zona capturada");
      return;
    }
    ws.capture = { titulo: t("Texto capturado"), texto: leido.texto, aviso: leido.aviso && tError(leido.aviso) };
  } catch (e) {
    ws.status = tError(e);
  }
}
