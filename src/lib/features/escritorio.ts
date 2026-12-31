import { listen } from "@tauri-apps/api/event";
import { api } from "../api";
import { escritorio, type Entrada } from "../api/escritorio";
import { t, tError } from "../i18n.svelte";
import { ws } from "../workspace.svelte";
import { inerte } from "./articulos";
import { capturar } from "./ocr";

export function guardarSeleccion(texto: string) {
  const titulo = texto.trim().split("\n", 1)[0].replace(/^[#>*\-\s]+/, "").slice(0, 60);
  ws.capture = { titulo, texto };
}

const esAbsoluta = (p: string) => /^(\/|[a-z]:\/)/i.test(p);
const nombre = (p: string) => p.slice(p.lastIndexOf("/") + 1);

async function guardarArchivos(rutas: string[], pregunta: string) {
  const dir = ws.targetDir;
  if (dir && (await ws.confirm(pregunta, t("Guardar")))) await ws.addFiles(rutas, dir);
}

export async function atender(e: Entrada) {
  switch (e.tipo) {
    case "Abrir": {
      let ruta = e.ruta;
      // Relativa: viene de un enlace `nuedu://`, que cualquier web puede abrir.
      if (!esAbsoluta(ruta)) {
        if (!(await ws.confirm(t("Un enlace pide abrir «{nombre}». ¿Abrirlo?", { nombre: ruta }), t("Abrir")))) return;
        ruta = `${ws.vaultRoot}/${ruta}`;
        await ws.refresh();
        // Solo lo que está en el árbol de la bóveda.
        if (ws.nodesByPath.get(ruta)?.is_dir !== false) {
          ws.status = t("El archivo no existe");
          return;
        }
      } else if (!ruta.startsWith(ws.vaultRoot + "/")) {
        return guardarArchivos([ruta], t("«{nombre}» está fuera de la bóveda. ¿Importar una copia?", { nombre: nombre(ruta) }));
      }
      return ws.open(ruta);
    }
    case "GuardarArchivos":
      return guardarArchivos(e.rutas, t("¿Guardar en Nuedu: {archivos}?", { archivos: e.rutas.map(nombre).join(", ") }));
    case "GuardarTexto":
      // Texto ajeno: la ventana de guardado es la confirmación.
      ws.capture = { titulo: e.titulo, texto: inerte(e.texto), fuente: e.fuente };
      return;
    case "Seleccion": {
      // Sin selección primaria (Windows, macOS) vale el portapapeles.
      const texto = (await escritorio.seleccionSistema()) ?? (await navigator.clipboard.readText().catch(() => ""));
      if (texto.trim()) guardarSeleccion(texto);
      else ws.status = t("No hay texto seleccionado");
      return;
    }
    case "Ocr":
      return capturar();
  }
}

/** Se llama al montar la app: aquí se vacía la cola de entradas. */
export function init() {
  let chain = Promise.resolve();
  const vaciar = () => {
    chain = chain
      .then(async () => {
        for (const e of await escritorio.entradasTake()) {
          // Hace falta una bóveda abierta y que no haya otro texto a medio guardar.
          while (!ws.ready || !ws.vaultRoot || ws.capture) await new Promise((r) => setTimeout(r, 200));
          await atender(e);
        }
      })
      .catch((e) => { ws.status = tError(e); });
  };
  void listen("entrada", vaciar).then(vaciar);
}
