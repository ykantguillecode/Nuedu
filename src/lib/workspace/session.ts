// Métodos de `ws`: sesión, configuración y favoritos.
import { api, type Feature, type VaultConfig } from "../api";
import { noteTab, findNode } from "./util";
import { t, tError } from "../i18n.svelte";
import type { Workspace, SessionState } from "../workspace.svelte";

export const session = {
  async init(this: Workspace) {
    const last = await api.lastVault().catch(() => null);
    if (last) await this.enter(last);
    else this.ready = true;
  },

  async openVault(this: Workspace) {
    const dir = await api.pickFolder();
    if (dir) await this.enter(dir);
  },

  async enter(this: Workspace, root: string) {
    if (this.vaultRoot && !(await this.flush())) {
      this.status = t("No se cambia de carpeta: hay notas sin guardar. {estado}", { estado: this.status });
      return;
    }
    this.ready = false;
    await this.run(async () => {
      root = await api.setVault(root); // canónica, como las rutas del árbol
      this.saveTimers.forEach(clearTimeout);
      this.titleTimers.forEach(clearTimeout);
      this.saveTimers.clear();
      this.titleTimers.clear();
      this.saveChains.clear();
      this.vaultRoot = root;
      this.tree = [];
      this.subjects = [];
      this.config = null;
      this.needsSetup = false;
      this.tabs = [];
      this.activeId = null;
      this.selectedDir = null;
      this.expanded = {};
      this.editorStates.clear();
      await api.saveLastVault(root);
      await this.loadConfig();
      await this.refresh();
      await this.loadFavorites();
      await this.restoreState();
      await api.watchVault().catch(() => {});
    });
    this.ready = true;
  },

  async restoreState(this: Workspace) {
    const raw = await api.metaRead(".", "workspace.json");
    if (!raw) return;
    let st: Partial<SessionState>;
    try { st = JSON.parse(raw); } catch { return; }
    for (const k of st.expanded ?? []) this.expanded[k] = true;
    this.selectedDir = st.selectedDir && findNode(this.tree, st.selectedDir) ? st.selectedDir : null;
    if (st.sideWidth) this.sideWidth = Math.min(520, Math.max(180, st.sideWidth));
    this.showSide = !this.compact && (st.showSide ?? true);
    if (!Object.keys(this.expanded).length) {
      for (const n of this.tree) if (n.is_dir) this.expanded[n.path] = true;
    }
    for (const t of st.tabs ?? []) {
      try {
        if (t.kind === "home") {
          // Las sesiones antiguas guardaban la carpeta de la asignatura.
          const subject = this.findSubject(t.path);
          if (subject) this.tabs.push(this.homeTab(subject));
        } else {
          this.tabs.push(noteTab(this.nextId++, t.path, await api.read(t.path)));
        }
      } catch { /* el archivo ya no existe */ }
    }
    const active = this.tabs.find((t) => t.path === st.active || (t.kind === "home" && st.active === this.folderOf(t.path)));
    this.activeId = (active ?? this.tabs[0])?.id ?? null;
  },

  session(this: Workspace) {
    const s: SessionState = {
      tabs: this.tabs.map((t) => ({ path: t.path, kind: t.kind })),
      active: this.active?.path ?? null,
      selectedDir: this.selectedDir,
      expanded: Object.keys(this.expanded).filter((k) => this.expanded[k]),
      sideWidth: this.sideWidth,
      showSide: this.compact || this.showSide,
    };
    return JSON.stringify(s);
  },

  persistSoon(this: Workspace, json: string) {
    if (!this.ready || !this.vaultRoot) return;
    clearTimeout(this.persistTimer);
    this.persistTimer = setTimeout(() => api.metaWrite(".", "workspace.json", json).catch(() => {}), 300);
  },

  /** Guarda todo; false si alguna nota no se pudo guardar (no cerrar la ventana). */
  async flush(this: Workspace): Promise<boolean> {
    let ok = true;
    for (const t of this.tabs) if (!(await this.saveAll(t.id))) ok = false;
    await this.subjectSave;
    if (this.ready && this.vaultRoot) {
      clearTimeout(this.persistTimer);
      await api.metaWrite(".", "workspace.json", this.session()).catch(() => {});
    }
    return ok;
  },

  async refresh(this: Workspace) {
    const [tree] = await Promise.all([api.tree(), this.loadSubjects()]);
    this.tree = tree;
  },

  async loadConfig(this: Workspace) {
    try {
      this.config = await api.configGet();
      this.needsSetup = this.config === null;
    } catch (e) {
      this.status = tError(e);
    }
  },

  async saveConfig(this: Workspace, config: VaultConfig): Promise<boolean> {
    try {
      const plain = JSON.parse(JSON.stringify(config)) as VaultConfig;
      await api.configSet(plain);
      this.config = plain;
      this.needsSetup = false;
      return true;
    } catch (e) {
      this.status = tError(e);
      return false;
    }
  },

  has(this: Workspace, feature: Feature): boolean {
    return this.config?.funciones[feature] ?? true;
  },

  async loadFavorites(this: Workspace) {
    if (!this.vaultRoot) return;
    const raw = await api.metaRead(".", "favorites.json").catch(() => null);
    if (!raw) { this.favorites = []; return; }
    try {
      const paths = JSON.parse(raw);
      if (!Array.isArray(paths)) throw new Error("Formato inválido");
      this.favorites = paths
        .filter((path): path is string => typeof path === "string")
        .map((path) => `${this.vaultRoot}/${path}`)
        .filter((path) => findNode(this.tree, path) !== null);
    } catch {
      this.favorites = [];
    }
  },

  async saveFavorites(this: Workspace) {
    if (!this.vaultRoot) return;
    const relative = this.favorites
      .filter((path) => path.startsWith(this.vaultRoot + "/"))
      .map((path) => path.slice(this.vaultRoot!.length + 1));
    const content = JSON.stringify(relative);
    this.favoriteSave = this.favoriteSave
      .catch(() => {})
      .then(() => api.metaWrite(".", "favorites.json", content))
      .catch((e) => { this.status = tError(e); });
    await this.favoriteSave;
  },

  toggleFavorite(this: Workspace, path: string) {
    this.favorites = this.favorites.includes(path)
      ? this.favorites.filter((favorite) => favorite !== path)
      : [...this.favorites, path];
    void this.saveFavorites();
  },
};
