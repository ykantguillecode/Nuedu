import type { VaultConfig } from "../api";

export const defaults = (): VaultConfig => ({
  version: 1, estudios: "universidad", fuente: "display", tamano: 15, ancho: 780,
  funciones: { asignaturas: true, favoritos: true, etiquetas: true, esquema: true, importarPdf: true, repaso: true },
});
