/** Si lo último fue el teclado: decide si un menú o un visor toman el foco y dibujan su marco. */
export const input = { keyboard: false };
export function trackInput() {
  const set = (keyboard: boolean) => {
    input.keyboard = keyboard;
    document.documentElement.toggleAttribute("data-kbd", keyboard);
  };
  const key = () => set(true), pointer = () => set(false);
  window.addEventListener("keydown", key, true);
  window.addEventListener("pointerdown", pointer, true);
  return () => {
    window.removeEventListener("keydown", key, true);
    window.removeEventListener("pointerdown", pointer, true);
  };
}

/** Enfoca un visor al abrirlo, salvo que se esté recorriendo las pestañas, o el árbol con el ratón. */
export function viewerFocus(node: HTMLElement) {
  const from = document.activeElement;
  if (!from?.closest("[role=tablist]") && (input.keyboard || !from?.closest(".side"))) node.focus({ preventScroll: true });
}

/** Árboles: flechas arriba y abajo entre filas; izquierda y derecha pliegan. */
export function treekeys(node: HTMLElement) {
  const h = (e: KeyboardEvent) => {
    const from = (e.target as HTMLElement).closest<HTMLElement>(".name");
    if (!from || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    const rows = [...node.querySelectorAll<HTMLElement>(".name")];
    const i = rows.indexOf(from);
    const to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: rows.length - 1 }[e.key];
    if (to !== undefined) rows[to]?.focus();
    else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      const toggle = from.closest(".row")?.querySelector<HTMLElement>("[aria-expanded]");
      if (toggle && toggle.getAttribute("aria-expanded") !== String(e.key === "ArrowRight")) toggle.click();
    } else return;
    e.preventDefault();
  };
  node.addEventListener("keydown", h);
  return { destroy: () => node.removeEventListener("keydown", h) };
}

export function wheelx(node: HTMLElement) {
  const h = (e: WheelEvent) => {
    if (node.scrollWidth <= node.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    e.preventDefault();
    node.scrollLeft += e.deltaY;
  };
  node.addEventListener("wheel", h, { passive: false });
  return { destroy: () => node.removeEventListener("wheel", h) };
}