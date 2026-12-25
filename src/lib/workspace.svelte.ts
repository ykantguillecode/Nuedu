import { save } from "@tauri-apps/plugin-dialog";
import { api, type Node, type ImportResult, type Feature, type Parcial, type Subject, type VaultConfig } from "./api";
import { external } from "./external";
import { editFm, readProps, splitFm } from "./frontmatter";
import type { EditorState } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import type { MenuItem } from "./menu";


export type TabKind = "note" | "home";
// `saved`: último contenido conocido en disco. `sync`: el H1 sigue al nombre del archivo.
// Las pestañas "home" tienen path `asignatura:<id>`.
export type Tab = {
  id: number; path: string; name: string; content: string; dirty: boolean; kind: TabKind;
  saved: string; sync: boolean;
};


type SessionState = {
  tabs: { path: string; kind: TabKind }[];
  active: string | null;
  selectedDir: string | null;
  expanded: string[];
  sideWidth: number;
  showSide: boolean;
};


type Dialog = {
  kind: "prompt" | "confirm";
  label: string;
  placeholder: string;
  initial: string;
  okText: string;
  resolve: (v: string | boolean | null) => void;
};


// ---------- utilidades ----------
const lastSeg = (p: string) => p.split("/").pop() ?? p;
const stem = (p: string) => lastSeg(p).replace(/\.md$/, "");
const HOME = "asignatura:";
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const H1 = /^#[ \t]+(.+?)[ \t]*#*[ \t]*$/;


export function titleOf(md: string): string | null {
  const body = md.slice(splitFm(md).bodyStart);
  for (const line of body.split("\n", 12)) {
    const l = line.trim();
    if (!l) continue;
    const m = H1.exec(l);
    return m ? m[1].trim() : null;
  }
  return null;
}


export function sanitizeName(s: string): string {
  return s
    .replace(/[\\/:*?"<>|`~]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+/, "")
    .replace(/[. ]+$/, "")
    .slice(0, 120);
}


const titleMatches = (md: string, path: string) => {
  const title = titleOf(md);
  return !!title && sanitizeName(title) === stem(path);
};

const noteTab = (id: number, path: string, content: string): Tab =>
  ({ id, path, name: stem(path), content, dirty: false, kind: "note", saved: content, sync: titleMatches(content, path) });

function replaceTitle(md: string, name: string) {
  const base = splitFm(md).bodyStart;
  let off = base;
  for (const line of md.slice(base).split("\n")) {
    if (line.trim()) {
      if (!H1.test(line.trim())) return null;
      const text = `# ${name}`;
      return {
        from: off,
        to: off + line.length,
        text,
        newDoc: md.slice(0, off) + text + md.slice(off + line.length),
      };
    }
    off += line.length + 1;
  }
  return null;
}


export function findNode(nodes: Node[], path: string): Node | null {
  for (const n of nodes) {
    if (n.path === path) return n;
    if (n.is_dir) {
      const f = findNode(n.children, path);
      if (f) return f;
    }
  }
  return null;
}
export const collectNotes = (n: Node): Node[] => (n.is_dir ? n.children.flatMap(collectNotes) : [n]);
export const countNotes = (n: Node) => collectNotes(n).length;


// ---------- estado principal ----------
class Workspace {
  vaultRoot = $state<string | null>(null);
  tree = $state<Node[]>([]);
  favorites = $state<string[]>([]);
  tabs = $state<Tab[]>([]);
  activeId = $state<number | null>(null);
  selectedDir = $state<string | null>(null);
  expanded = $state<Record<string, boolean>>({});
  sideWidth = $state(280);
  showSide = $state(true);
  showMap = $state(false);
  status = $state("");
  dialog = $state<Dialog | null>(null);
  menu = $state<{ x: number; y: number; items: MenuItem[] } | null>(null);


  picker = $state<{ path: string; resolve: (v: string | null) => void } | null>(null);
  drag = $state<{ path: string; label: string; x: number; y: number } | null>(null);
  dropTarget = $state<string | null>(null);
  nativeOver = $state(false);


  emoji = $state<{ current: string; allowRemove: boolean; resolve: (v: string | null) => void } | null>(null);
  compact = false;


  subjects = $state<Subject[]>([]);
  config = $state<VaultConfig | null>(null);
  /** true si la bóveda no tiene config.json: toca abrir el asistente. */
  needsSetup = $state(false);

  nodesByPath = $derived.by(() => {
    const map = new Map<string, Node>();
    const walk = (nodes: Node[]) => nodes.forEach((n) => { map.set(n.path, n); if (n.is_dir) walk(n.children); });
    walk(this.tree);
    return map;
  });
  notes = $derived.by(() => [...this.nodesByPath.values()].filter((n) => !n.is_dir));

  ready = false;
  nextId = 1;
  editorStates = new Map<number, EditorState>();
  view: EditorView | null = null;
  saveTimers = new Map<number, ReturnType<typeof setTimeout>>();
  titleTimers = new Map<number, ReturnType<typeof setTimeout>>();
  persistTimer: ReturnType<typeof setTimeout> | undefined;
  fsBusy: Promise<void> = Promise.resolve();
  favoriteSave: Promise<void> = Promise.resolve();
  saveChains = new Map<number, Promise<boolean>>();
  moving: Promise<unknown> = Promise.resolve();
  subjectSave: Promise<unknown> = Promise.resolve();
  subjectPending = 0;


  get active() { return this.tabs.find((t) => t.id === this.activeId) ?? null; }
  get activePath() { return this.active?.path ?? null; }
  get targetDir() { return this.selectedDir ?? this.vaultRoot; }
  get vaultName() { return this.vaultRoot ? lastSeg(this.vaultRoot) : ""; }
  byId(id: number) { return this.tabs.find((t) => t.id === id); }
  tabByPath(p: string) { return this.tabs.find((t) => t.path === p); }


  /** Operaciones que cambian rutas: los guardados esperan a que terminen. */
  async locked(fn: () => Promise<void>) {
    const p = fn();
    this.moving = p.catch(() => {});
    await p;
  }

  async run(fn: () => Promise<void>) {
    try { await fn(); } catch (e) { this.status = String(e); }
  }


  // ---------- diálogos y menú ----------
  ask(label: string, placeholder = "", initial = ""): Promise<string | null> {
    return new Promise((resolve) => {
      this.dialog = { kind: "prompt", label, placeholder, initial, okText: "Aceptar", resolve: resolve as Dialog["resolve"] };
    });
  }


  confirm(label: string, okText = "Aceptar"): Promise<boolean> {
    return new Promise((resolve) => {
      this.dialog = { kind: "confirm", label, placeholder: "", initial: "", okText, resolve: resolve as Dialog["resolve"] };
    });
  }


  answer(value: string | boolean | null) {
    const d = this.dialog;
    this.dialog = null;
    if (!d) return;
    if (d.kind === "confirm") d.resolve(value === true);
    else d.resolve(typeof value === "string" && value.trim() ? value.trim() : null);
  }


  showMenu(e: MouseEvent, items: MenuItem[]) {
    const h = items.reduce((n, i) => n + (i.separator ? 9 : 28), 12);
    this.menu = {
      x: Math.max(4, Math.min(e.clientX, window.innerWidth - 232)),
      y: Math.max(4, Math.min(e.clientY, window.innerHeight - h - 8)),
      items,
    };
  }


  // ---------- sesión ----------
  async init() {
    const last = await api.lastVault().catch(() => null);
    if (last) await this.enter(last);
    else this.ready = true;
  }


  async openVault() {
    const dir = await api.pickFolder();
    if (dir) await this.enter(dir);
  }


  async enter(root: string) {
    if (this.vaultRoot && !(await this.flush())) {
      this.status = `No se cambia de carpeta: hay notas sin guardar. ${this.status}`;
      return;
    }
    this.ready = false;
    await this.run(async () => {
      await api.setVault(root);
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
  }


  async restoreState() {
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
  }


  session() {
    const s: SessionState = {
      tabs: this.tabs.map((t) => ({ path: t.path, kind: t.kind })),
      active: this.active?.path ?? null,
      selectedDir: this.selectedDir,
      expanded: Object.keys(this.expanded).filter((k) => this.expanded[k]),
      sideWidth: this.sideWidth,
      showSide: this.compact || this.showSide,
    };
    return JSON.stringify(s);
  }


  persistSoon(json: string) {
    if (!this.ready || !this.vaultRoot) return;
    clearTimeout(this.persistTimer);
    this.persistTimer = setTimeout(() => api.metaWrite(".", "workspace.json", json).catch(() => {}), 300);
  }


  /** Guarda todo; false si alguna nota no se pudo guardar (no cerrar la ventana). */
  async flush(): Promise<boolean> {
    let ok = true;
    for (const t of this.tabs) if (!(await this.saveAll(t.id))) ok = false;
    await this.subjectSave;
    if (this.ready && this.vaultRoot) {
      clearTimeout(this.persistTimer);
      await api.metaWrite(".", "workspace.json", this.session()).catch(() => {});
    }
    return ok;
  }

  // ---------- pestañas ----------
  async refresh() {
    const [tree] = await Promise.all([api.tree(), this.loadSubjects()]);
    this.tree = tree;
  }

  async loadSubjects() {
    if (this.subjectPending) return;
    try {
      const subjects = await api.subjectsGet();
      if (this.subjectPending) return;
      this.subjects = subjects;
      for (const t of this.tabs) {
        if (t.kind !== "home") continue;
        const s = this.subjectById(t.path.slice(HOME.length));
        if (s) t.name = s.nombre;
      }
    } catch (e) {
      this.status = String(e);
    }
  }

  async loadConfig() {
    try {
      this.config = await api.configGet();
      this.needsSetup = this.config === null;
    } catch (e) {
      this.status = String(e);
    }
  }

  async saveConfig(config: VaultConfig): Promise<boolean> {
    try {
      const plain = JSON.parse(JSON.stringify(config)) as VaultConfig;
      await api.configSet(plain);
      this.config = plain;
      this.needsSetup = false;
      return true;
    } catch (e) {
      this.status = String(e);
      return false;
    }
  }

  has(feature: Feature): boolean {
    return this.config?.funciones[feature] ?? true;
  }

  async loadFavorites() {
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
  }


  async saveFavorites() {
    if (!this.vaultRoot) return;
    const relative = this.favorites
      .filter((path) => path.startsWith(this.vaultRoot + "/"))
      .map((path) => path.slice(this.vaultRoot!.length + 1));
    const content = JSON.stringify(relative);
    this.favoriteSave = this.favoriteSave
      .catch(() => {})
      .then(() => api.metaWrite(".", "favorites.json", content))
      .catch((e) => { this.status = String(e); });
    await this.favoriteSave;
  }


  toggleFavorite(path: string) {
    this.favorites = this.favorites.includes(path)
      ? this.favorites.filter((favorite) => favorite !== path)
      : [...this.favorites, path];
    void this.saveFavorites();
  }


  async open(path: string) {
    await this.run(async () => {
      let t = this.tabByPath(path);
      if (!t) {
        const content = await api.read(path);
        // Otra llamada pudo abrirla mientras se leía.
        if (!this.tabByPath(path)) this.tabs.push(noteTab(this.nextId++, path, content));
        t = this.tabByPath(path)!;
      }
      this.activeId = t.id;
      if (this.compact) this.showSide = false;
    });
  }

  homeTab(s: Subject): Tab {
    return { id: this.nextId++, path: HOME + s.id, name: s.nombre, content: "", saved: "", dirty: false, sync: false, kind: "home" };
  }

  /** Acepta id, `asignatura:<id>` o la carpeta (absoluta) asociada. */
  openHome(ref: string) {
    const s = this.findSubject(ref);
    if (!s) { this.status = "Esa carpeta no es una asignatura"; return; }
    let t = this.tabByPath(HOME + s.id);
    if (!t) {
      this.tabs.push(this.homeTab(s));
      t = this.tabByPath(HOME + s.id)!;
    }
    this.activeId = t.id;
    if (this.compact) this.showSide = false;
  }

  setContent(id: number, text: string) {
    const tab = this.byId(id);
    if (!tab || tab.kind !== "note") return;
    tab.content = text;
    tab.dirty = true;
    this.status = "Editando…";
    clearTimeout(this.saveTimers.get(id));
    this.saveTimers.set(id, setTimeout(() => this.saveNow(id), 600));
    clearTimeout(this.titleTimers.get(id));
    this.titleTimers.set(id, setTimeout(() => this.syncTitle(id), 1500));
  }


  /** Guardados encadenados por pestaña; false si no se pudo escribir. */
  saveNow(id: number): Promise<boolean> {
    clearTimeout(this.saveTimers.get(id));
    this.saveTimers.delete(id);
    const prev = this.saveChains.get(id) ?? Promise.resolve(true);
    const next = prev.then(() => this.write(id));
    this.saveChains.set(id, next);
    return next;
  }

  /** Guarda hasta que no queden cambios (se puede teclear durante una escritura). */
  async saveAll(id: number): Promise<boolean> {
    do {
      if (!(await this.saveNow(id))) return false;
    } while (this.byId(id)?.dirty);
    return true;
  }

  async write(id: number): Promise<boolean> {
    await this.moving;
    const tab = this.byId(id);
    if (!tab || tab.kind !== "note" || !tab.dirty) return true;
    const snapshot = tab.content;
    try {
      const disk = await api.read(tab.path);
      let conflict = "";
      if (disk !== tab.saved && disk !== snapshot) {
        conflict = await this.writeConflict(tab.path, disk);
        tab.saved = disk;
      }
      await api.write(tab.path, snapshot);
      tab.saved = snapshot;
      if (tab.content === snapshot) tab.dirty = false;
      this.status = conflict
        ? `«${tab.name}» cambió fuera de Nuedu: la otra versión está en «${conflict}»`
        : "Guardado";
      if (conflict) await this.refresh().catch(() => {});
      return true;
    } catch (e) {
      this.status = `No se pudo guardar «${tab.name}»: ${e}`;
      return false;
    }
  }

  async writeConflict(path: string, content: string): Promise<string> {
    const dir = path.slice(0, path.lastIndexOf("/"));
    for (let i = 1; ; i++) {
      const name = `${stem(path)} (conflicto${i > 1 ? ` ${i}` : ""})`;
      let copy: string;
      try {
        copy = await api.createNote(dir, name);
      } catch (e) {
        if (i < 50 && String(e).includes("Ya existe")) continue;
        throw e;
      }
      await api.write(copy, content);
      return lastSeg(copy);
    }
  }

  async close(id: number) {
    if (!(await this.saveAll(id))) {
      const t = this.byId(id);
      if (!t || !(await this.confirm(`No se pudo guardar «${t.name}». ¿Cerrar y perder los cambios?`, "Descartar cambios"))) return;
    }
    this.drop(id);
  }

  /** Quita la pestaña sin guardar. */
  drop(id: number) {
    clearTimeout(this.saveTimers.get(id));
    clearTimeout(this.titleTimers.get(id));
    this.saveChains.delete(id);
    const i = this.tabs.findIndex((t) => t.id === id);
    if (i < 0) return;
    this.tabs.splice(i, 1);
    this.editorStates.delete(id);
    if (this.activeId === id) this.activeId = this.tabs[Math.min(i, this.tabs.length - 1)]?.id ?? null;
  }

  async closeOthers(id: number) {
    for (const t of [...this.tabs]) if (t.id !== id) await this.close(t.id);
    this.activeId = id;
  }


  async closeAll() {
    for (const t of [...this.tabs]) await this.close(t.id);
  }


  cycle(dir: 1 | -1) {
    const n = this.tabs.length;
    if (n < 2) return;
    const i = this.tabs.findIndex((t) => t.id === this.activeId);
    this.activeId = this.tabs[(i + dir + n) % n].id;
  }


  // ---------- nombres y rutas ----------
  remap(oldPath: string, newPath: string) {
    const re = (p: string) =>
      p === oldPath ? newPath : p.startsWith(oldPath + "/") ? newPath + p.slice(oldPath.length) : p;
    for (const t of this.tabs) {
      if (t.kind === "home") {
        // Sin subjects.json el id derivado es la carpeta y cambia con ella.
        const id = t.path.slice(HOME.length);
        if (this.subjectById(id) || !this.vaultRoot) continue;
        const moved = re(`${this.vaultRoot}/${id}`).slice(this.vaultRoot.length + 1);
        const s = this.subjectById(moved);
        if (s) { t.path = HOME + s.id; t.name = s.nombre; }
        continue;
      }
      const np = re(t.path);
      if (np !== t.path) {
        t.path = np;
        t.name = stem(np);
      }
    }
    const ex: Record<string, boolean> = {};
    for (const k of Object.keys(this.expanded)) ex[re(k)] = this.expanded[k];
    this.expanded = ex;
    if (this.selectedDir) this.selectedDir = re(this.selectedDir);
    this.favorites = this.favorites.map(re);
    void this.saveFavorites();
  }


  async syncTitle(id: number) {
    const tab = this.byId(id);
    if (!tab || tab.kind !== "note" || !tab.sync) return;
    const title = titleOf(tab.content);
    if (!title) return;
    const want = sanitizeName(title);
    if (!want || want === stem(tab.path)) return;
    await this.run(async () => {
      if (!(await this.saveAll(id))) return;
      await this.relocate(tab.path, () => api.rename(tab.path, want));
    });
  }

  /** Renombra o mueve en disco y actualiza pestañas, favoritos y selección. */
  async relocate(oldPath: string, op: () => Promise<string>): Promise<string> {
    let newPath = oldPath;
    await this.locked(async () => {
      newPath = await op();
      await this.refresh();
      this.remap(oldPath, newPath);
    });
    return newPath;
  }

  async saveUnder(path: string): Promise<boolean> {
    for (const t of this.tabs) {
      if (t.kind === "note" && (t.path === path || t.path.startsWith(path + "/")) && !(await this.saveAll(t.id))) return false;
    }
    return true;
  }

  applyTitle(tab: Tab, name: string) {
    const r = replaceTitle(tab.content, name);
    if (!r) return;
    tab.sync = true;
    if (tab.id === this.activeId && this.view) {
      this.view.dispatch({ changes: { from: r.from, to: r.to, insert: r.text } });
    } else {
      tab.content = r.newDoc;
      tab.dirty = true;
      this.editorStates.delete(tab.id);
      void this.saveNow(tab.id);
    }
  }

  async renameEntry(n: Node) {
    const current = n.is_dir ? n.name : n.name.replace(/\.md$/, "");
    const raw = await this.ask(`Renombrar «${current}»`, "", current);
    if (!raw) return;
    const name = sanitizeName(raw);
    if (!name || name === current) return;
    await this.run(async () => {
      if (!(await this.saveUnder(n.path))) return;
      const newPath = await this.relocate(n.path, () => api.rename(n.path, name));
      if (n.is_dir) return;
      const t = this.tabByPath(newPath);
      const md = t ? t.content : await api.read(newPath);
      // El H1 solo se reescribe si coincidía con el nombre anterior.
      if (!titleMatches(md, n.path)) return;
      if (t) return this.applyTitle(t, name);
      const r = replaceTitle(md, name);
      if (r) await api.write(newPath, r.newDoc);
    });
  }

  async deleteEntry(n: Node) {
    const label = n.is_dir ? n.name : n.name.replace(/\.md$/, "");
    const what = n.is_dir ? `la carpeta «${label}» y todo su contenido` : `la nota «${label}»`;
    if (!(await this.confirm(`¿Mover ${what} a la papelera?`, "Mover a la papelera"))) return;
    await this.run(async () => {
      const inside = (p: string) => p === n.path || p.startsWith(n.path + "/");
      if (!(await this.saveUnder(n.path))) return;
      await this.locked(() => api.remove(n.path));
      for (const t of [...this.tabs]) if (inside(t.path)) this.drop(t.id);
      this.favorites = this.favorites.filter((path) => !inside(path));
      await this.saveFavorites();
      if (this.selectedDir && inside(this.selectedDir)) this.selectedDir = null;
      await this.refresh();
    });
  }

  // ---------- cambios hechos fuera de la app ----------
  onFsChange(paths: string[]) {
    this.fsBusy = this.fsBusy.then(() => this.handleFs(paths)).catch(() => {});
  }


  async handleFs(paths: string[]) {
    await this.moving;
    if (!this.vaultRoot) return;
    await this.refresh().catch(() => {});
    for (const t of [...this.tabs]) {
      if (t.kind === "home") {
        if (!this.subjectById(t.path.slice(HOME.length))) this.drop(t.id);
        continue;
      }
      if (!paths.includes(t.path)) continue;
      await this.saveChains.get(t.id);
      try {
        const disk = await api.read(t.path);
        if (disk === t.saved) continue;
        if (disk === t.content) {
          t.saved = disk;
          t.dirty = false;
        } else if (!t.dirty) this.reloadFromDisk(t, disk);
        else await this.saveNow(t.id);
      } catch {
        if (!t.dirty) this.drop(t.id);
        else this.status = `«${t.name}» se eliminó del disco; tienes cambios sin guardar`;
      }
    }
    if (this.selectedDir && !findNode(this.tree, this.selectedDir)) this.selectedDir = null;
    const validFavorites = this.favorites.filter((path) => findNode(this.tree, path) !== null);
    if (validFavorites.length !== this.favorites.length) {
      this.favorites = validFavorites;
      await this.saveFavorites();
    }
  }


  reloadFromDisk(t: Tab, text: string) {
    t.content = text;
    t.saved = text;
    t.dirty = false;
    t.sync = titleMatches(text, t.path);
    if (t.id === this.activeId && this.view) {
      this.view.dispatch({
        changes: { from: 0, to: this.view.state.doc.length, insert: text },
        annotations: [external.of(true)],
      });
    } else {
      this.editorStates.delete(t.id);
    }
    this.status = `«${t.name}» se actualizó desde el disco`;
  }


  // ---------- mover, propiedades y arrastre ----------
  async moveEntry(path: string, destDir: string) {
    await this.run(async () => {
      if (!(await this.saveUnder(path))) return;
      this.expanded[destDir] = true;
      await this.relocate(path, () => api.move(path, destDir));
      this.status = "Movido";
    });
  }

  pickFolder(path: string): Promise<string | null> {
    return new Promise((resolve) => { this.picker = { path, resolve }; });
  }


  answerPicker(v: string | null) {
    const p = this.picker;
    this.picker = null;
    p?.resolve(v);
  }


  async moveWithPicker(path: string) {
    const dest = await this.pickFolder(path);
    if (dest) await this.moveEntry(path, dest);
  }


  setProperty(key: string, value: string | string[] | null) {
    const tab = this.active;
    if (tab?.kind === "note") void this.editNote(tab.path, [[key, value]]);
  }

  /** Cambia propiedades del frontmatter de una nota, abierta o no. */
  async editNote(path: string, props: [string, string | string[] | null][]) {
    const t = this.tabByPath(path);
    if (t) {
      const v = t.id === this.activeId ? this.view : null;
      let changed = false;
      for (const [key, value] of props) {
        const edit = editFm(v ? v.state.doc.toString() : t.content, key, value);
        if (!edit) continue;
        changed = true;
        if (v) {
          const head = v.state.selection.main.head;
          const shifted = head >= edit.to ? head + edit.insert.length - edit.to : edit.insert.length;
          v.dispatch({ changes: { from: 0, to: edit.to, insert: edit.insert }, selection: { anchor: shifted } });
        } else {
          t.content = edit.insert + t.content.slice(edit.to);
          t.dirty = true;
          this.editorStates.delete(t.id);
        }
      }
      if (changed) await this.saveNow(t.id);
      return;
    }
    const before = await api.read(path);
    let md = before;
    for (const [key, value] of props) {
      const edit = editFm(md, key, value);
      if (edit) md = edit.insert + md.slice(edit.to);
    }
    if (md !== before) await api.write(path, md);
  }

  dirAt(px: number, py: number): string | null {
    const r = window.devicePixelRatio || 1;
    const el = document.elementFromPoint(px / r, py / r) as HTMLElement | null;
    return el?.closest<HTMLElement>("[data-dropdir]")?.dataset.dropdir ?? null;
  }


  onNativeDrop(p: {
    type: "enter" | "over" | "drop" | "leave";
    paths?: string[];
    position?: { x: number; y: number };
  }) {
    if (p.type === "leave") {
      this.nativeOver = false;
      this.dropTarget = null;
      return;
    }
    this.nativeOver = p.type !== "drop";
    const dest = p.position ? this.dirAt(p.position.x, p.position.y) : null;
    this.dropTarget = p.type === "drop" ? null : dest;
    if (p.type === "drop") void this.importDropped(p.paths ?? [], dest);
  }


  /** Copia imágenes soltadas a adjuntos/ y las inserta en la nota abierta. */
  async importImages(paths: string[]) {
    const note = this.active?.kind === "note" ? this.active.path : null;
    if (!note || !this.view) {
      this.status = "Abre una nota antes de soltar imágenes";
      return;
    }
    await this.run(async () => {
      const rels: string[] = [];
      for (const p of paths) rels.push(await api.importImage(p, note));
      if (this.activePath !== note || !this.view) {
        this.status = "Imágenes guardadas en adjuntos/, sin insertar: cambiaste de nota";
        return;
      }
      (await import("./blocks")).insertImages(this.view, rels);
    });
  }

  async importDropped(paths: string[], dir: string | null) {
    const images = paths.filter((p) => /\.(png|jpe?g|gif|webp|svg|bmp|avif)$/i.test(p));
    if (images.length) await this.importImages(images);
    paths = paths.filter((p) => !images.includes(p));
    if (!paths.length) return;
    const d = dir ?? this.targetDir;
    if (!d) {
      this.status = "Abre una carpeta antes de soltar archivos";
      return;
    }
    await this.run(async () => {
      const pdfs: string[] = [];
      let last: string | null = null;
      let skipped = 0;
      for (const p of paths) {
        const ext = p.split(".").pop()?.toLowerCase();
        if (ext === "pdf") pdfs.push(p);
        else if (ext === "md") last = await api.importMd(p, d);
        else skipped++;
      }
      let failed: ImportResult[] = [];
      if (pdfs.length) {
        const res = await api.importPdfPaths(pdfs, d, (done, total, file) => {
          this.status = file ? `Importando PDF ${done + 1}/${total}: ${file}…` : "Terminando importación…";
        });
        failed = res.failed;
        last = res.ok[res.ok.length - 1]?.note ?? last;
      }
      await this.refresh();
      if (last) {
        this.expanded[d] = true;
        await this.open(last);
      }
      const parts = ["Importado"];
      if (failed.length) {
        parts.push(`${failed.length} PDF con error: ${failed.map((r) => `${r.file} (${r.error})`).join("; ")}`);
      }
      if (skipped) parts.push(`${skipped} archivo(s) ignorados: solo .pdf, .md e imágenes`);
      this.status = parts.join(" · ");
    });
  }


  // ---------- emojis e iconos ----------
  pickEmoji(current = "", allowRemove = false): Promise<string | null> {
    return new Promise((resolve) => { this.emoji = { current, allowRemove, resolve }; });
  }


  answerEmoji(v: string | null) {
    const e = this.emoji;
    this.emoji = null;
    e?.resolve(v);
  }


  async insertEmoji() {
    const v = this.view;
    if (!v) return;
    const e = await this.pickEmoji();
    if (!e) return;
    v.dispatch(v.state.replaceSelection(e));
    v.focus();
  }


  async chooseIcon(path: string, isDir: boolean, current: string | null) {
    const e = await this.pickEmoji(current ?? "", !!current);
    if (e === null) return;
    await this.setIcon(path, isDir, e || null);
  }


  async setIcon(path: string, isDir: boolean, emoji: string | null) {
    await this.run(async () => {
      if (isDir) await api.metaWrite(path, "icon.txt", emoji ?? "");
      else await this.editNote(path, [["icono", emoji]]);
      const node = findNode(this.tree, path);
      if (node) node.icon = emoji;
    });
  }


  iconOf(t: Tab): string {
    if (t.kind === "note") return readProps(t.content).icono || this.nodesByPath.get(t.path)?.icon || "";
    return this.nodesByPath.get(this.folderOf(t.path) ?? "")?.icon || "";
  }

  // ---------- asignaturas y parciales ----------
  subjectById(id: string) { return this.subjects.find((s) => s.id === id); }

  findSubject(ref: string): Subject | undefined {
    const id = ref.startsWith(HOME) ? ref.slice(HOME.length) : ref;
    return this.subjectById(id) ?? this.subjects.find((s) => this.abs(s.carpeta) === ref);
  }

  /** Ruta absoluta de una `carpeta` relativa. */
  abs(carpeta: string | null): string | null {
    return carpeta && this.vaultRoot ? `${this.vaultRoot}/${carpeta}` : null;
  }

  folderOf(tabPath: string): string | null {
    return this.abs(this.subjectById(tabPath.slice(HOME.length))?.carpeta ?? null);
  }

  /** Notas de una asignatura; con `parcial` null, las que no tienen ninguno. */
  notesOf(subjectId: string, parcial?: string | null): Node[] {
    return this.notes.filter((n) => n.subject === subjectId && (parcial === undefined || n.parcial === parcial));
  }

  async saveSubjects(subjects: Subject[]): Promise<boolean> {
    const plain = JSON.parse(JSON.stringify(subjects)) as Subject[];
    this.subjects = plain;
    this.subjectPending++;
    const result = this.subjectSave.then(async () => {
      let ok = true;
      try {
        await api.subjectsSet(plain);
      } catch (e) {
        this.status = String(e);
        ok = false;
      }
      this.subjectPending--;
      await this.refresh().catch(() => {});
      return ok;
    });
    this.subjectSave = result;
    return result;
  }

  nameTaken(nombre: string, except?: string) {
    return same(nombre, "ninguna") || this.subjects.some((s) => s.id !== except && same(s.nombre, nombre));
  }

  updateSubject(id: string, patch: Partial<Omit<Subject, "id">>): Promise<boolean> {
    return this.saveSubjects(this.subjects.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  }

  /** Crea la asignatura y, salvo `conCarpeta: false`, asocia una carpeta con su nombre. Devuelve el id. */
  async createSubject(nombre: string, conCarpeta = true): Promise<string | null> {
    nombre = nombre.trim();
    if (!this.vaultRoot || !nombre) return null;
    if (this.nameTaken(nombre)) { this.status = `Ya existe la asignatura «${nombre}»`; return null; }
    // Copia previa: sin subjects.json, crear la carpeta ya la derivaría como asignatura.
    const list = [...this.subjects];
    let carpeta: string | null = null;
    if (conCarpeta) {
      carpeta = sanitizeName(nombre);
      try {
        await api.createDir(this.vaultRoot, carpeta);
      } catch (e) {
        if (!String(e).includes("Ya existe")) { this.status = String(e); return null; }
      }
    }
    const existing = list.find((s) => carpeta && s.carpeta === carpeta);
    if (existing) { this.status = `La carpeta «${carpeta}» ya es de «${existing.nombre}»`; return null; }
    const id = crypto.randomUUID();
    const ok = await this.saveSubjects([...list, {
      id, nombre, alias: [], carpeta, color: "#0078d4", profesor: "", creditos: "", cuatrimestre: "",
      descripcion: "", parciales: [],
    }]);
    return ok ? id : null;
  }

  /** El nombre anterior queda como alias: las notas no se reescriben. */
  async renameSubject(id: string, nombre: string): Promise<boolean> {
    nombre = nombre.trim();
    const s = this.subjectById(id);
    if (!s || !nombre || nombre === s.nombre) return false;
    if (this.nameTaken(nombre, id)) { this.status = `Ya existe la asignatura «${nombre}»`; return false; }
    const alias = [...s.alias.filter((a) => !same(a, nombre)), ...(same(s.nombre, nombre) ? [] : [s.nombre])];
    return this.updateSubject(id, { nombre, alias });
  }

  /** Solo quita la definición: notas y carpetas se quedan. */
  deleteSubject(id: string): Promise<boolean> {
    const tab = this.tabByPath(HOME + id);
    if (tab) this.drop(tab.id);
    return this.saveSubjects(this.subjects.filter((s) => s.id !== id));
  }

  async addParcial(subjectId: string, nombre: string, fecha = ""): Promise<string | null> {
    nombre = nombre.trim();
    const s = this.subjectById(subjectId);
    if (!s || !nombre) return null;
    if (same(nombre, "ninguno") || s.parciales.some((p) => same(p.nombre, nombre))) {
      this.status = `Ya existe «${nombre}»`;
      return null;
    }
    const id = crypto.randomUUID();
    const ok = await this.updateSubject(subjectId, { parciales: [...s.parciales, { id, nombre, fecha, carpeta: null }] });
    return ok ? id : null;
  }

  async updateParcial(subjectId: string, parcialId: string, patch: Partial<Omit<Parcial, "id">>): Promise<boolean> {
    const s = this.subjectById(subjectId);
    const old = s?.parciales.find((p) => p.id === parcialId);
    if (!s || !old) return false;
    const nombre = patch.nombre?.trim();
    if (patch.nombre !== undefined && (!nombre || same(nombre, "ninguno")
      || s.parciales.some((p) => p.id !== parcialId && same(p.nombre, nombre)))) {
      this.status = "Nombre de parcial no válido o repetido";
      return false;
    }
    const oldName = old.nombre;
    const notes = nombre && nombre !== oldName ? this.notesOf(subjectId, parcialId) : [];
    const ok = await this.updateSubject(subjectId, {
      parciales: s.parciales.map((p) => (p.id === parcialId ? { ...p, ...patch, ...(nombre ? { nombre } : {}) } : p)),
    });
    if (!ok || !notes.length) return ok;
    // Los parciales no tienen alias: hay que actualizar las notas que lo nombran.
    await this.run(async () => {
      for (const n of notes) {
        const md = this.tabByPath(n.path)?.content ?? await api.read(n.path);
        if (same(readProps(md).parcial, oldName)) await this.editNote(n.path, [["parcial", nombre!]]);
      }
      await this.refresh();
    });
    return ok;
  }

  deleteParcial(subjectId: string, parcialId: string): Promise<boolean> {
    const s = this.subjectById(subjectId);
    if (!s) return Promise.resolve(false);
    return this.updateSubject(subjectId, { parciales: s.parciales.filter((p) => p.id !== parcialId) });
  }

  /**
   * Asigna una nota editando su frontmatter (no mueve el archivo).
   * subjectId: id, null = ninguna, undefined = la de la carpeta.
   * parcialId: id, null = ninguno, undefined = el de la carpeta.
   */
  async assignNote(path: string, subjectId: string | null | undefined, parcialId?: string | null) {
    const s = subjectId ? this.subjectById(subjectId) : undefined;
    if (subjectId && !s) return;
    const asignatura = subjectId === null ? "ninguna" : s?.nombre ?? null;
    const parcial = parcialId === null ? "ninguno" : s?.parciales.find((p) => p.id === parcialId)?.nombre ?? null;
    await this.run(async () => {
      await this.editNote(path, [["asignatura", asignatura], ["parcial", parcial]]);
      await this.refresh();
    });
  }

  /** Nota nueva dentro de una asignatura (y parcial), tenga o no carpeta. */
  async newSubjectNote(subjectId: string, parcialId?: string) {
    const s = this.subjectById(subjectId);
    if (!s || !this.vaultRoot) return;
    const p = s.parciales.find((x) => x.id === parcialId);
    const name = await this.ask("Nombre de la nota", "Ej. Cultivos iniciadores");
    if (!name) return;
    const dir = [p?.carpeta, s.carpeta].map((c) => this.abs(c ?? null)).find((d) => d && this.nodesByPath.has(d)) ?? this.vaultRoot;
    await this.run(async () => {
      const path = await api.createNote(dir, sanitizeName(name));
      const props: [string, string][] = [];
      const home = this.abs(s.carpeta);
      if (!home || (dir !== home && !dir.startsWith(home + "/"))) props.push(["asignatura", s.nombre]);
      if (p && this.abs(p.carpeta) !== dir) props.push(["parcial", p.nombre]);
      await this.editNote(path, props);
      await this.refresh();
      await this.open(path);
    });
  }

  // ---------- acciones ----------
  async newSubject() {
    if (!this.vaultRoot) return;
    const name = await this.ask("Nombre de la asignatura", "Ej. Ingeniería Genética");
    if (!name) return;
    const id = await this.createSubject(name);
    if (id) this.openHome(id);
  }

  async newDir(parent: Node) {
    const name = await this.ask(`Nueva carpeta en ${parent.name}`, "Ej. Parcial 1");
    if (!name) return;
    await this.run(async () => {
      await api.createDir(parent.path, name);
      await this.refresh();
    });
  }


  async newNote(dir?: string) {
    const d = dir ?? this.targetDir;
    if (!d) return;
    const name = await this.ask("Nombre de la nota", "Ej. Cultivos iniciadores");
    if (!name) return;
    await this.run(async () => {
      const p = await api.createNote(d, sanitizeName(name));
      await this.refresh();
      await this.open(p);
    });
  }


  async importPdf(dir?: string) {
    const d = dir ?? this.targetDir;
    if (!d) return;
    await this.run(async () => {
      const res = await api.importPdfs(d, (done, total, file) => {
        this.status = file ? `Importando PDF ${done + 1}/${total}: ${file}…` : "Terminando importación…";
      });
      if (!res) { this.status = ""; return; }
      await this.finishPdfImport(d, res.ok, res.failed);
    });
  }


  async finishPdfImport(d: string, ok: ImportResult[], failed: ImportResult[]) {
    await this.refresh();
    const first = ok[0]?.note;
    if (first) {
      this.expanded[d] = true;
      await this.open(first);
    }
    const base = ok.length === 1 ? "PDF importado" : `${ok.length} PDF importados`;
    this.status = failed.length
      ? `${base}; ${failed.length} con error: ${failed.map((r) => `${r.file} (${r.error})`).join("; ")}`
      : base;
  }


  async exportPath(path: string, format: "md" | "html", name: string) {
    await this.run(async () => {
      const md = this.tabByPath(path)?.content ?? await api.read(path);
      const dest = await save({
        defaultPath: `${name}.${format}`,
        filters: [{ name: format.toUpperCase(), extensions: [format] }],
      });
      if (!dest) return;
      const out = format === "md" ? md : await (await import("./exportHtml")).renderHtml(md, path);
      await api.writeTextExport(dest, out);
      this.status = `Exportado: ${dest}`;
    });
  }

  async exportActive(format: "md" | "html") {
    const t = this.active;
    if (t?.kind === "note") await this.exportPath(t.path, format, t.name);
  }


  async pdfCollect(n: Node, base: string | null) {
    const open = this.tabByPath(n.path);
    const content = open && open.kind === "note" ? open.content : await api.read(n.path);
    const group = base ? n.path.slice(base.length + 1).split("/").slice(0, -1).join(" › ") : "";
    return {
      path: n.path,
      title: titleOf(content) ?? n.name.replace(/\.md$/, ""),
      icon: readProps(content).icono || n.icon || "",
      content,
      group,
    };
  }


  async exportPdfNote(path?: string) {
    const p = path ?? this.active?.path;
    if (!p) return;
    const node = findNode(this.tree, p);
    if (!node) return;
    await this.run(async () => {
      this.status = "Generando PDF…";
      const { buildPdf, savePdf } = await import("./pdf");
      const bytes = await buildPdf([await this.pdfCollect(node, null)]);
      const dest = await savePdf(bytes, node.name.replace(/\.md$/, ""));
      this.status = dest ? `PDF exportado: ${dest}` : "";
    });
  }


  async exportPdfDir(dir?: string) {
    const d = dir ?? this.selectedDir;
    if (!d) return;
    const node = findNode(this.tree, d);
    if (!node || !node.is_dir) return;
    await this.run(async () => {
      const files = collectNotes(node).filter((n) => n.path.endsWith(".md"));
      if (!files.length) { this.status = "La carpeta no tiene notas"; return; }
      this.status = `Generando PDF de ${files.length} notas…`;
      const { buildPdf, savePdf } = await import("./pdf");
      const notes = [];
      for (const f of files) notes.push(await this.pdfCollect(f, node.path));
      const bytes = await buildPdf(notes, { coverTitle: node.name });
      const dest = await savePdf(bytes, node.name);
      this.status = dest ? `PDF exportado: ${dest}` : "";
    });
  }


  insertTable(rows = 3, cols = 3) {
    const v = this.view;
    if (!v) return;
    const head = "| " + Array.from({ length: cols }, (_, i) => `Columna ${i + 1}`).join(" | ") + " |";
    const sep = "| " + Array(cols).fill("---").join(" | ") + " |";
    const row = "|" + "    |".repeat(cols);
    const table = [head, sep, ...Array(rows).fill(row)].join("\n");
    const line = v.state.doc.lineAt(v.state.selection.main.head);
    const filled = line.text.trim() !== "";
    const prefix = filled ? "\n\n" : "";
    const at = filled ? line.to : line.from;
    v.dispatch({
      changes: { from: at, insert: `${prefix}${table}\n` },
      selection: { anchor: at + prefix.length + 2 },
      scrollIntoView: true,
    });
    v.focus();
  }
}


export const ws = new Workspace();