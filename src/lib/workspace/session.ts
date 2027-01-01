// Métodos de `ws`: sesión, configuración y favoritos.
import { api, type Feature, type VaultConfig } from "../api";
import { noteTab, findNode, lastSeg, HOME } from "./util";
import { t, tError } from "../i18n.svelte";
import { vaciarLienzos } from "../canvas/guardado";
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
    let restored = false;
    this.status = ""; // que no quede el error de un intento anterior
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
      this.favorites = [];
      this.favoritesBroken = false;
      this.subjectBase = [];
      // Antes que nada que pueda fallar: una bóveda abierta siempre se vigila.
      await api.watchVault().catch((e) => { this.status = t("No se pueden vigilar los cambios externos: {error}", { error: tError(e) }); });
      await api.saveLastVault(root).catch((e) => { this.status = tError(e); });
      await this.loadConfig();
      await this.refresh();
      await this.loadFavorites();
      await this.restoreState();
      restored = true;
    });
    this.unreadSession = restored ? null : this.session();
    this.ready = true;
  },

  async restoreState(this: Workspace) {
    const raw = await api.metaRead(".", "workspace.json");
    if (!raw) return;
    let st: Partial<SessionState>;
    st = JSON.parse(raw); // si está corrupta, `enter` avisa y no la pisa
    // Rutas relativas a la bóveda; las sesiones antiguas las guardaban absolutas.
    const abs = (p: string) => (p.startsWith(HOME) || /^([\\/]|[a-z]:)/i.test(p) ? p : `${this.vaultRoot}/${p}`);
    for (const k of st.expanded ?? []) this.expanded[abs(k)] = true;
    const dir = st.selectedDir ? abs(st.selectedDir) : null;
    this.selectedDir = dir && findNode(this.tree, dir) ? dir : null;
    if (st.sideWidth) this.sideWidth = Math.min(520, Math.max(180, st.sideWidth));
    this.showSide = !this.compact && (st.showSide ?? true);
    if (!Object.keys(this.expanded).length) {
      for (const n of this.tree) if (n.is_dir) this.expanded[n.path] = true;
    }
    for (const saved of st.tabs ?? []) {
      const t = { ...saved, path: abs(saved.path) };
      try {
        if (t.kind === "home") {
          // Las sesiones antiguas guardaban la carpeta de la asignatura.
          const subject = this.findSubject(t.path);
          if (subject) this.tabs.push(this.homeTab(subject));
        } else if (t.kind === "file") {
          if (this.nodesByPath.has(t.path)) this.openView("file", t.path, lastSeg(t.path));
        } else if (t.kind === "note") {
          this.tabs.push(noteTab(this.nextId++, t.path, await api.read(t.path)));
        }
      } catch { /* el archivo ya no existe */ }
    }
    const last = st.active ? abs(st.active) : null;
    const active = this.tabs.find((t) => t.path === last || (t.kind === "home" && last === this.folderOf(t.path)));
    this.activeId = (active ?? this.tabs[0])?.id ?? null;
  },

  session(this: Workspace) {
    const rel = (p: string) => (p.startsWith(this.vaultRoot + "/") ? p.slice(this.vaultRoot!.length + 1) : p);
    // Las vistas virtuales (repaso, examen, plugin) no se recuperan.
    const kept = this.tabs.filter((t) => t.kind === "note" || t.kind === "home" || t.kind === "file");
    const s: SessionState = {
      tabs: kept.map((t) => ({ path: rel(t.path), kind: t.kind })),
      active: this.active && kept.includes(this.active) ? rel(this.active.path) : null,
      selectedDir: this.selectedDir ? rel(this.selectedDir) : null,
      expanded: Object.keys(this.expanded).filter((k) => this.expanded[k]).map(rel),
      sideWidth: this.sideWidth,
      showSide: this.compact || this.showSide,
    };
    return JSON.stringify(s);
  },

  persistSoon(this: Workspace, json: string) {
    if (!this.ready || !this.vaultRoot || json === this.unreadSession) return;
    clearTimeout(this.persistTimer);
    this.persistTimer = setTimeout(() => api.metaWrite(".", "workspace.json", json).catch(() => {}), 300);
  },

  /** Guarda todo; false si alguna nota no se pudo guardar (no cerrar la ventana). */
  async flush(this: Workspace): Promise<boolean> {
    let ok = true;
    for (const t of [...this.tabs]) {
      await this.flushTitle(t.id);
      if (!(await this.saveAll(t.id))) ok = false;
    }
    if (!(await vaciarLienzos())) ok = false;
    await this.subjectSave;
    await this.favoriteSave;
    if (this.ready && this.vaultRoot && this.session() !== this.unreadSession) {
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

  // Nunca poda: un árbol incompleto borraría favoritos. El panel ya filtra al pintar.
  async loadFavorites(this: Workspace) {
    if (!this.vaultRoot) return;
    const saving = this.favoriteSave;
    try {
      const raw = await api.metaRead(".", "favorites.json");
      const paths = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(paths)) throw new Error("Formato inválido");
      if (saving !== this.favoriteSave) return; // se marcó algo mientras se leía
      this.favoritesBroken = false;
      this.favorites = paths
        .filter((path): path is string => typeof path === "string")
        .map((path) => `${this.vaultRoot}/${path}`);
    } catch {
      this.favoritesBroken = true;
      this.status = t("No se puede leer favorites.json: los favoritos no se guardan");
    }
  },

  async saveFavorites(this: Workspace) {
    if (!this.vaultRoot) return;
    if (this.favoritesBroken) {
      this.status = t("No se puede leer favorites.json: los favoritos no se guardan");
      return;
    }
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
