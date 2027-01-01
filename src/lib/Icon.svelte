<script lang="ts" module>
  // Trazos 24x24; sin dependencia de iconos.
  export const PATHS = {
    sun: "M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0zM12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4",
    moon: "M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z",
    monitor: "M4 5h16v11H4zM9 20h6M12 16v4",
    book: "M12 6c-2-1.6-5-2-8-1.5v14c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5v-14c-3-.5-6-.1-8 1.5zM12 6v14",
    files: "M4 6a1 1 0 0 1 1-1h4l2 2h8a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z",
    open: "M4 18V6a1 1 0 0 1 1-1h4l2 2h7v3M4 19l2.5-8H22l-2.5 8z",
    file: "M6 3h8l4 4v14H6zM14 3v4h4",
    note: "M6 3h8l4 4v14H6zM14 3v4h4M9 14h6M12 11v6",
    folderPlus: "M4 6a1 1 0 0 1 1-1h4l2 2h8a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1zM9 13.5h6M12 10.5v6",
    search: "M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0zM15.5 15.5l5 5",
    star: "m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9z",
    tag: "M20 13 13 20 3 10V3h7zM7.5 7.5h.01",
    settings: "M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1M15 4v4M9 10v4M17 16v4",
    plus: "M12 5v14M5 12h14",
    minus: "M5 12h14",
    maximize: "M5 5h14v14H5z",
    restore: "M5 9h10v10H5zM9 9V5h10v10h-4",
    x: "M6 6l12 12M18 6 6 18",
    dot: "M12 8.5a3.5 3.5 0 1 0 .01 0zM12 10.5v3M10.5 12h3",
    right: "m9 6 6 6-6 6",
    left: "m15 6-6 6 6 6",
    down: "m6 9 6 6 6-6",
    home: "M4 11 12 4l8 7M6 9.5V20h12V9.5M10 20v-6h4v6",
    trash: "M4 7h16M10 7V4h4v3M6 7l1 13h10l1-13M10 11v5M14 11v5",
    edit: "M4 20h4L19 9l-4-4L4 16zM13 7l4 4",
    more: "M4.5 12h1.5M11.25 12h1.5M18 12h1.5",
    download: "M12 4v11M7 11l5 5 5-5M5 20h14",
    pdf: "M6 3h8l4 4v14H6zM14 3v4h4M12 11v6M9 14l3 3 3-3",
    map: "M3 10h6v4H3zM15 4h6v4h-6zM15 16h6v4h-6zM9 12h3V6h3M12 12v6h3",
    panel: "M4 5h16v14H4zM15 5v14",
    calendar: "M5 6h14v14H5zM5 10h14M9 3v5M15 3v5",
    fit: "M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5",
    expand: "M4 4h16v16H4zM8 12h8M12 8v8",
    collapse: "M4 4h16v16H4zM8 12h8",
    bold: "M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z",
    italic: "M10 5h8M6 19h8M14 5l-4 14",
    list: "M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01",
    ordered: "M10 6h10M10 12h10M10 18h10M4 4h1.5v5M4 14h2.5L4 19h2.5",
    tasks: "M4 5h6v6H4zM5.5 8l1.3 1.3L9 7M13 8h7M4 14h6v6H4zM13 17h7",
    quote: "M5 17c3-1 4-3 4-6H5V7h5v4M14 17c3-1 4-3 4-6h-4V7h5v4",
    strike: "M16 7c-1-3-8-3-8 1 0 2 2 3 4 4M4 12h16M8 17c1 3 8 3 8-1 0-1-.3-1.700-1-2.300",
    heading: "M6 5v14M18 5v14M6 12h12",
    code: "m8 7-5 5 5 5M16 7l5 5-5 5",
    link: "M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1.500 1.500M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1.500-1.500",
    image: "M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5M15.5 9h.01",
    sigma: "M17 5H7l6 7-6 7h10",
    table: "M4 5h16v14H4zM4 10h16M10 5v14",
    eraser: "M8 20h12M4 15l10-10 6 6-9 9H9zM9 10l6 6",
    select: "M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M11 4h2M11 20h2M4 11v2M20 11v2",
    undo: "M9 7 4 12l5 5M4 12h11a5 5 0 0 1 0 10h-2",
    redo: "m15 7 5 5-5 5M20 12H9a5 5 0 0 0 0 10h2",
    smile: "M12 3a9 9 0 1 0 .01 0zM8.500 14c2 2.500 5 2.500 7 0M9 9.500h.01M15 9.500h.01",
  };
  export type IconName = keyof typeof PATHS;
</script>

<script lang="ts">
  let { name, size = 18, fill = false }: { name: IconName; size?: number; fill?: boolean } = $props();
</script>

<svg width={size} height={size} viewBox="0 0 24 24" fill={fill ? "currentColor" : "none"} stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <path d={PATHS[name]} />
</svg>
