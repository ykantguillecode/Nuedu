import { isNote } from "./fileKinds";
import { ws } from "./workspace.svelte";

function canDrop(src: string, dest: string): boolean {
  if (dest === src || dest.startsWith(src + "/")) return false;
  return src.slice(0, src.lastIndexOf("/")) !== dest;
}

/** ¿La nota ya está en el grupo "id\nparcial"? Entonces soltarla no debe escribir nada. */
export function sameGroup(n: { subject: string | null; parcial: string | null }, target: string): boolean {
  const [subject, parcial] = target.split("\n");
  if ((n.subject ?? "") !== subject) return false;
  return !parcial || (parcial === "-" ? n.parcial === null : n.parcial === parcial);
}

export function dragsource(node: HTMLElement, getInfo: () => { path: string; label: string }) {
  let startX = 0;
  let startY = 0;
  let active = false;
  let tracking = false;

  function stop() {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("keydown", key);
    tracking = false;
    active = false;
    ws.drag = null;
    ws.dropTarget = null;
    document.body.style.userSelect = "";
  }

  function down(e: PointerEvent) {
    if (e.button !== 0) return;
    startX = e.clientX;
    startY = e.clientY;
    tracking = true;
    active = false;
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("keydown", key);
  }

  function move(e: PointerEvent) {
    if (!tracking) return;
    if (!active) {
      if (Math.hypot(e.clientX - startX, e.clientY - startY) < 6) return;
      active = true;
      const { path, label } = getInfo();
      ws.drag = { path, label, x: e.clientX, y: e.clientY };
      document.body.style.userSelect = "none";
    }
    if (!ws.drag) return;
    ws.drag.x = e.clientX;
    ws.drag.y = e.clientY;
    const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
    // Vista virtual: soltar una nota la asigna (no la mueve). Valor: "id\nparcial".
    const assign = el?.closest<HTMLElement>("[data-dropassign]")?.dataset.dropassign;
    const node = ws.nodesByPath.get(ws.drag.path);
    if (assign !== undefined && node && !node.is_dir) {
      // Solo las notas tienen frontmatter donde anotar la asignatura.
      ws.dropTarget = !isNote(node.path) || sameGroup(node, assign) ? null : assign;
      return;
    }
    const dest = el?.closest<HTMLElement>("[data-dropdir]")?.dataset.dropdir ?? null;
    ws.dropTarget = dest && canDrop(ws.drag.path, dest) ? dest : null;
  }

  async function up() {
    const wasActive = active;
    const src = ws.drag?.path;
    const dest = ws.dropTarget;
    stop();
    if (!wasActive) return;
    const swallow = (ev: Event) => { ev.stopPropagation(); ev.preventDefault(); };
    window.addEventListener("click", swallow, { capture: true, once: true });
    setTimeout(() => window.removeEventListener("click", swallow, true), 0);
    if (!src || !dest) return;
    if (dest.includes("\n")) {
      // parcial vacío = el de la carpeta; "-" = ninguno
      const [subject, parcial] = dest.split("\n");
      await ws.assignNote(src, subject || null, parcial === "-" ? null : parcial || undefined);
    } else await ws.moveEntry(src, dest);
  }

  function key(e: KeyboardEvent) {
    if (e.key === "Escape") stop();
  }

  node.addEventListener("pointerdown", down);
  return {
    destroy() {
      node.removeEventListener("pointerdown", down);
      stop();
    },
  };
}