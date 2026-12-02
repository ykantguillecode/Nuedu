import { api, type Node, type ImportResult } from "./api";
import { external } from "./external";
import { editFm, readProps, splitFm } from "./frontmatter";
import type { EditorState } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import type { MenuItem } from "./menu";


export type TabKind = "note" | "home";
export type Tab = { id: number; path: string; name: string; content: string; dirty: boolean; kind: TabKind };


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


  ready = false;
  nextId = 1;
  editorStates = new Map<number, EditorState>();
  view: EditorView | null = null;
  saveTimers = new Map<number, ReturnType<typeof setTimeout>>();
  titleTimers = new Map<number, ReturnType<typeof setTimeout>>();
  persistTimer: ReturnType<typeof setTimeout> | undefined;
  fsBusy: Promise<void> = Promise.resolve();
  favoriteSave: Promise<void> = Promise.resolve();


  get active() { return this.tabs.find((t) => t.id === this.activeId) ?? null; }
  get activePath() { return this.active?.path ?? null; }
  get targetDir() { return this.selectedDir ?? this.vaultRoot; }
  get vaultName() { return this.vaultRoot ? lastSeg(this.vaultRoot) : ""; }
  byId(id: number) { return this.tabs.find((t) => t.id === id); }
  tabByPath(p: string) { return this.tabs.find((t) => t.path === p); }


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
    this.ready = false;
    await this.run(async () => {
      await api.setVault(root);
      await api.saveLastVault(root);
      this.vaultRoot = root;
      this.tabs = [];
      this.activeId = null;
      this.selectedDir = null;
      this.expanded = {};
      this.editorStates.clear();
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
    this.showSide = !this.compact;
    if (!Object.keys(this.expanded).length) {
      for (const n of this.tree) if (n.is_dir) this.expanded[n.path] = true;
    }
    for (const t of st.tabs ?? []) {
      try {
        if (t.kind === "home") {
          if (findNode(this.tree, t.path)) {
            this.tabs.push({ id: this.nextId++, path: t.path, name: lastSeg(t.path), content: "", dirty: false, kind: "home" });
          }
        } else {
          const content = await api.read(t.path);
          this.tabs.push({ id: this.nextId++, path: t.path, name: stem(t.path), content, dirty: false, kind: "note" });
        }
      } catch { /* el archivo ya no existe */ }
    }
    this.activeId = (this.tabs.find((t) => t.path === st.active) ?? this.tabs[0])?.id ?? null;
  }


  session() {
    const s: SessionState = {
      tabs: this.tabs.map((t) => ({ path: t.path, kind: t.kind })),
      active: this.active?.path ?? null,
      selectedDir: this.selectedDir,
      expanded: Object.keys(this.expanded).filter((k) => this.expanded[k]),
      sideWidth: this.sideWidth,
      showSide: this.showSide,
    };
    return JSON.stringify(s);
  }


  persistSoon(json: string) {
    if (!this.ready || !this.vaultRoot) return;
    clearTimeout(this.persistTimer);
    this.persistTimer = setTimeout(() => api.metaWrite(".", "workspace.json", json).catch(() => {}), 300);
  }


  async flush() {
    for (const t of this.tabs) await this.saveNow(t.id);
    if (this.ready && this.vaultRoot) {
      clearTimeout(this.persistTimer);
      await api.metaWrite(".", "workspace.json", this.session()).catch(() => {});
    }
  }


  // ---------- pestañas ----------
  async refresh() { this.tree = await api.tree(); }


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
        this.tabs.push({ id: this.nextId++, path, name: stem(path), content, dirty: false, kind: "note" });
        t = this.tabByPath(path)!;
      }
      this.activeId = t.id;
      if (this.compact) this.showSide = false;
    });
  }


  openHome(path: string) {
    let t = this.tabByPath(path);
    if (!t) {
      this.tabs.push({ id: this.nextId++, path, name: lastSeg(path), content: "", dirty: false, kind: "home" });
      t = this.tabByPath(path)!;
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


  async saveNow(id: number) {
    clearTimeout(this.saveTimers.get(id));
    this.saveTimers.delete(id);
    const tab = this.byId(id);
    if (!tab || tab.kind !== "note" || !tab.dirty) return;
    const snapshot = tab.content;
    await this.run(async () => {
      await api.write(tab.path, snapshot);
      if (tab.content === snapshot) tab.dirty = false;
      this.status = "Guardado";
    });
  }


  async close(id: number) {
    await this.saveNow(id);
    clearTimeout(this.saveTimers.get(id));
    clearTimeout(this.titleTimers.get(id));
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
      const np = re(t.path);
      if (np !== t.path) {
        t.path = np;
        t.name = t.kind === "home" ? lastSeg(np) : stem(np);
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
    if (!tab || tab.kind !== "note") return;
    const title = titleOf(tab.content);
    if (!title) return;
    const want = sanitizeName(title);
    if (!want || want === stem(tab.path)) return;
    await this.run(async () => {
      await this.saveNow(id);
      const oldPath = tab.path;
      const newPath = await api.rename(oldPath, want);
      this.remap(oldPath, newPath);
      await this.refresh();
    });
  }


  applyTitle(tab: Tab, name: string) {
    const r = replaceTitle(tab.content, name);
    if (!r) return;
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
      for (const t of this.tabs) {
        if (t.kind === "note" && t.dirty && (t.path === n.path || t.path.startsWith(n.path + "/"))) {
          await this.saveNow(t.id);
        }
      }
      const newPath = await api.rename(n.path, name);
      this.remap(n.path, newPath);
      await this.refresh();
      if (!n.is_dir) {
        const t = this.tabByPath(newPath);
        if (t) {
          this.applyTitle(t, name);
        } else {
          const md = await api.read(newPath);
          const r = replaceTitle(md, name);
          if (r) await api.write(newPath, r.newDoc);
        }
      }
    });
  }


  async deleteEntry(n: Node) {
    const label = n.is_dir ? n.name : n.name.replace(/\.md$/, "");
    const what = n.is_dir ? `la carpeta «${label}» y todo su contenido` : `la nota «${label}»`;
    if (!(await this.confirm(`¿Mover ${what} a la papelera?`, "Mover a la papelera"))) return;
    await this.run(async () => {
      for (const t of [...this.tabs]) {
        if (t.path === n.path || t.path.startsWith(n.path + "/")) {
          t.dirty = false;
          await this.close(t.id);
        }
      }
      await api.remove(n.path);
      this.favorites = this.favorites.filter((path) => path !== n.path && !path.startsWith(n.path + "/"));
      await this.saveFavorites();
      if (this.selectedDir && (this.selectedDir === n.path || this.selectedDir.startsWith(n.path + "/"))) {
        this.selectedDir = null;
      }
      await this.refresh();
    });
  }


  // ---------- cambios hechos fuera de la app ----------
  onFsChange(paths: string[]) {
    this.fsBusy = this.fsBusy.then(() => this.handleFs(paths)).catch(() => {});
  }


  async handleFs(paths: string[]) {
    if (!this.vaultRoot) return;
    await this.refresh().catch(() => {});
    for (const t of [...this.tabs]) {
      if (t.kind === "home") {
        if (!findNode(this.tree, t.path)) await this.close(t.id);
        continue;
      }
      if (!paths.includes(t.path)) continue;
      try {
        const disk = await api.read(t.path);
        if (disk !== t.content && !t.dirty) this.reloadFromDisk(t, disk);
      } catch {
        if (!t.dirty) await this.close(t.id);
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
    t.dirty = false;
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
      for (const t of this.tabs) {
        if (t.kind === "note" && t.dirty && (t.path === path || t.path.startsWith(path + "/"))) {
          await this.saveNow(t.id);
        }
      }
      const newPath = await api.move(path, destDir);
      this.remap(path, newPath);
      this.expanded[destDir] = true;
      await this.refresh();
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
    if (!tab || tab.kind !== "note") return;
    const edit = editFm(tab.content, key, value);
    if (!edit) return;
    const v = this.view;
    if (v) {
      const head = v.state.selection.main.head;
      const shifted = head >= edit.to ? head + edit.insert.length - edit.to : edit.insert.length;
      v.dispatch({
        changes: { from: 0, to: edit.to, insert: edit.insert },
        selection: { anchor: shifted },
      });
    } else {
      tab.content = edit.insert + tab.content.slice(edit.to);
      tab.dirty = true;
      this.editorStates.delete(tab.id);
      void this.saveNow(tab.id);
    }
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


  async importDropped(paths: string[], dir: string | null) {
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
      if (skipped) parts.push(`${skipped} archivo(s) ignorados: solo .pdf y .md`);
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
      if (isDir) {
        await api.metaWrite(path, "icon.txt", emoji ?? "");
      } else {
        const t = this.tabByPath(path);
        if (t && t.id === this.activeId) {
          this.setProperty("icono", emoji);
        } else if (t) {
          const e = editFm(t.content, "icono", emoji);
          if (e) {
            t.content = e.insert + t.content.slice(e.to);
            t.dirty = true;
            this.editorStates.delete(t.id);
            await this.saveNow(t.id);
          }
        } else {
          const md = await api.read(path);
          const e = editFm(md, "icono", emoji);
          if (e) await api.write(path, e.insert + md.slice(e.to));
        }
      }
      const node = findNode(this.tree, path);
      if (node) node.icon = emoji;
    });
  }


  iconOf(t: Tab): string {
    if (t.kind === "note") return readProps(t.content).icono || findNode(this.tree, t.path)?.icon || "";
    return findNode(this.tree, t.path)?.icon || "🏠";
  }


  // ---------- acciones ----------
  async newSubject() {
    if (!this.vaultRoot) return;
    const name = await this.ask("Nombre de la asignatura", "Ej. Ingeniería Genética");
    if (!name) return;
    await this.run(async () => {
      const p = await api.createDir(this.vaultRoot!, name);
      await this.refresh();
      this.openHome(p);
    });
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
    const t = this.tabByPath(path);
    if (t) await this.saveNow(t.id);
    await this.run(async () => {
      const dest = await api.exportNote(path, format, name);
      this.status = dest ? `Exportado: ${dest}` : "";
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