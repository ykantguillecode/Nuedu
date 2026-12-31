// SDK de plugins de Nuedu (API 1). Define `window.nuedu`; todo pasa por postMessage.
// No es una barrera de seguridad: los permisos los comprueba la app en cada mensaje.
(() => {
  const pending = new Map();
  const commands = new Map();
  const listeners = {};
  let next = 0;

  const call = (metodo, ...args) =>
    new Promise((resolve, reject) => {
      const id = ++next;
      pending.set(id, { resolve, reject });
      parent.postMessage({ nuedu: 1, id, metodo, args }, "*");
    });

  addEventListener("message", (e) => {
    const m = e.data;
    if (e.source !== parent || m?.nuedu !== 1) return;
    if (m.evento === "comando") return commands.get(m.datos.id)?.();
    if (m.evento) return (listeners[m.evento] ?? []).forEach((fn) => fn(m.datos));
    const p = pending.get(m.id);
    if (!p) return;
    pending.delete(m.id);
    if (m.ok) p.resolve(m.valor);
    else p.reject(new Error(m.error));
  });

  window.nuedu = {
    nota: {
      /** { ruta, contenido } de la nota actual, o null. */
      leer: () => call("nota.leer"),
      insertar: (texto) => call("nota.insertar", texto),
      reemplazar: (texto) => call("nota.reemplazar", texto),
    },
    boveda: {
      listar: () => call("boveda.listar"),
      leer: (ruta) => call("boveda.leer", ruta),
      crear: (nombre, contenido, carpeta = "") => call("boveda.crear", nombre, contenido, carpeta),
    },
    ui: {
      comando: (id, titulo, fn) => {
        commands.set(id, fn);
        return call("ui.comando", id, titulo);
      },
      panel: () => call("ui.panel"),
      aviso: (texto) => call("ui.aviso", texto),
    },
    datos: {
      leer: async () => JSON.parse((await call("datos.leer")) ?? "null"),
      guardar: (valor) => call("datos.guardar", JSON.stringify(valor)),
    },
    /** Eventos "nota-abierta" y "nota-guardada"; requieren el permiso nota.leer. */
    on: (evento, fn) => (listeners[evento] ??= []).push(fn),
  };
})();
