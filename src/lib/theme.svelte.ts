// Tema de la aplicación (no de la bóveda): se guarda en localStorage.
export type Theme = "light" | "dark" | "system";

const media = typeof matchMedia === "function" ? matchMedia("(prefers-color-scheme: light)") : null;
function stored(): Theme {
  try {
    const v = localStorage.getItem("nuedu.theme");
    if (v === "light" || v === "dark") return v;
  } catch { /* sin almacenamiento */ }
  return "system";
}

export const theme = $state({ pref: stored(), systemLight: media?.matches ?? false });
media?.addEventListener("change", (e) => (theme.systemLight = e.matches));

export const isDark = () => (theme.pref === "system" ? !theme.systemLight : theme.pref === "dark");

export function setTheme(pref: Theme) {
  theme.pref = pref;
  try { localStorage.setItem("nuedu.theme", pref); } catch { /* sin almacenamiento */ }
}
