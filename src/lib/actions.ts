export function wheelx(node: HTMLElement) {
  const h = (e: WheelEvent) => {
    if (node.scrollWidth <= node.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    e.preventDefault();
    node.scrollLeft += e.deltaY;
  };
  node.addEventListener("wheel", h, { passive: false });
  return { destroy: () => node.removeEventListener("wheel", h) };
}