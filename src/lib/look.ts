// Los widgets del editor comparan esto para redibujarse al cambiar de idioma o tema.
import { i18n } from "./i18n.svelte";
import { isDark } from "./theme.svelte";

export const look = () => `${i18n.lang} ${isDark()}`;
