import { ajustesVision, reconocer, type Leido } from "../api/reconocer";
import { formulasMalas } from "../canvas/formulas";
import { limites, type Trazo } from "../canvas/model";
import { locale, t, tError } from "../i18n.svelte";
import { ws } from "../workspace.svelte";

/** PNG de los trazos, recortado y sobre blanco. */
async function aPng(trazos: Trazo[]): Promise<number[]> {
  const c = limites(trazos), margen = 24;
  const x = c.x1 - margen, y = c.y1 - margen, w = c.x2 - c.x1 + 2 * margen, h = c.y2 - c.y1 + 2 * margen;
  const escala = Math.min(2, 2000 / Math.max(w, h));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w * escala}" height="${h * escala}" viewBox="${x} ${y} ${w} ${h}">` +
    `${trazos.map((v) => `<path d="${v.d}" fill="${v.color}"/>`).join("")}</svg>`;
  const img = new Image();
  img.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
  await img.decode();
  const lienzo = Object.assign(document.createElement("canvas"), { width: Math.ceil(w * escala), height: Math.ceil(h * escala) });
  const g = lienzo.getContext("2d")!;
  g.fillStyle = "#ffffff";
  g.fillRect(0, 0, lienzo.width, lienzo.height);
  g.drawImage(img, 0, 0);
  const blob = await new Promise<Blob | null>((r) => lienzo.toBlob(r, "image/png"));
  return Array.from(new Uint8Array(await blob!.arrayBuffer()));
}

/** Deja el resultado en `CaptureModal`, sin pisar otro texto que esté a la espera. */
export async function revisar(captura: NonNullable<typeof ws.capture>) {
  while (ws.capture) await new Promise((r) => setTimeout(r, 200));
  ws.capture = captura;
}

/** Con el modelo de visión si está puesto; si no, o si falla, con el OCR y avisando. */
export async function extraerTexto(trazos: Trazo[], lienzo: string) {
  try {
    const png = await aPng(trazos);
    const { base, modelo } = ajustesVision();
    const avisos: string[] = [];
    let leido: Leido | null = null;
    if (modelo) {
      try {
        leido = await reconocer.vision(base, modelo, png);
      } catch (e) {
        avisos.push(tError(e));
      }
    } else avisos.push(t("No hay modelo de visión (Ajustes, Herramientas locales)."));
    if (!leido) {
      leido = await reconocer.ocr(png);
      avisos.push(t("Leído con OCR: con letra a mano suele salir mal."));
      if (leido.aviso) avisos.push(tError(leido.aviso));
    }
    if (!leido.texto.trim()) {
      ws.status = [...avisos, t("No se encontró texto en el lienzo")].join(" ");
      return;
    }
    if (leido.idioma) {
      const idioma = new Intl.DisplayNames(locale(), { type: "language" }).of(leido.idioma);
      avisos.push(t("Idioma detectado: {idioma}", { idioma }));
    }
    const malas = formulasMalas(leido.texto);
    if (malas.length) avisos.push(t("Revisa estas fórmulas: {lista}", { lista: malas.join(" · ") }));
    await revisar({ titulo: t("Texto del lienzo"), texto: leido.texto, aviso: avisos.join("\n"), lienzo });
  } catch (e) {
    ws.fail(tError(e));
  }
}
