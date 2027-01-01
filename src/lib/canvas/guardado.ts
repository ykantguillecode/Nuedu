// Escritura del lienzo: una cada vez y solo el último estado. Vive fuera del editor para que
// cerrar la pestaña o la ventana no pierda lo que queda por escribir.
import type { Guardado } from "../api";

export class Cuaderno {
  /** Contenido conocido en disco. */
  disco: string;
  /** Estado sin guardar. */
  pendiente: string | null = null;
  /** Lo que hay en disco si cambió por fuera; hasta resolverlo no se escribe. */
  conflicto: string | null = null;
  /** Trazos que aún se están calculando. */
  acabando: Promise<unknown> = Promise.resolve();
  avisar: (error?: unknown) => void = () => {};
  private cadena: Promise<boolean> = Promise.resolve(true);

  constructor(disco: string, private escribir: (esperado: string, svg: string) => Promise<Guardado>) {
    this.disco = disco;
  }

  cambiar(svg: string) {
    this.pendiente = svg;
    void this.vaciar();
  }

  /** false si queda algo sin escribir. */
  vaciar(): Promise<boolean> {
    return (this.cadena = this.cadena.then(() => this.guardar()));
  }

  private async guardar() {
    await this.acabando;
    while (this.pendiente !== null) {
      if (this.conflicto !== null) return false;
      const svg = this.pendiente;
      try {
        const r = await this.escribir(this.disco, svg);
        if (r.estado === "conflicto") {
          this.conflicto = r.disco;
          this.avisar();
          return false;
        }
      } catch (e) {
        this.avisar(e);
        return false;
      }
      this.disco = svg;
      if (this.pendiente === svg) this.pendiente = null;
    }
    return true;
  }

  sobrescribir() {
    this.disco = this.conflicto!;
    this.conflicto = null;
    return this.vaciar();
  }

  /** Descarta lo pendiente y devuelve lo que hay en disco. */
  recargar() {
    this.disco = this.conflicto!;
    this.conflicto = this.pendiente = null;
    return this.disco;
  }
}

/** Por ruta: los abiertos y los cerrados que aún no se pudieron escribir. */
export const cuadernos = new Map<string, Cuaderno>();

/** Guarda los lienzos (o los de `ruta` y sus subcarpetas); false si alguno no se pudo. */
export async function vaciarLienzos(ruta?: string): Promise<boolean> {
  const lista = [...cuadernos].filter(([p]) => !ruta || p === ruta || p.startsWith(`${ruta}/`));
  return (await Promise.all(lista.map(([, c]) => c.vaciar()))).every(Boolean);
}
