import { ws } from "./workspace.svelte";

export function canDrop(src: string, dest: string): boolean {
  if (dest === src || dest.startsWith(src + "/")) return false;
  return src.slice(0, src.lastIndexOf("/")) !== dest;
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
    if (src && dest) await ws.moveEntry(src, dest);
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