// Métodos de `ws`: operaciones sobre archivos, propiedades y cambios externos.
import { api, type Node } from "../api";
import { editFm } from "../frontmatter";
import { rebaseLinks } from "../images";
import { isNote } from "../fileKinds";
import { t, tError } from "../i18n.svelte";
import { stem, lastSeg, HOME, titleOf, sanitizeName, titleMatches, replaceTitle, findNode, toDisk } from "./util";
import { vaciarLienzos } from "../canvas/guardado";
import type { Workspace, Tab } from "../workspace.svelte";

export const files = {
  remap(this: Workspace, oldPath: string, newPath: string) {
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
        t.name = t.kind === "file" ? lastSeg(np) : stem(np);
      }
    }
    const ex: Record<string, boolean> = {};
    for (const k of Object.keys(this.expanded)) ex[re(k)] = this.expanded[k];
    this.expanded = ex;
    if (this.selectedDir) this.selectedDir = re(this.selectedDir);
    this.favorites = this.favorites.map(re);
    void this.saveFavorites();
  },

  async syncTitle(this: Workspace, id: number) {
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
  },

  /** Renombra o mueve en disco y actualiza pestañas, favoritos y selección. */
  async relocate(this: Workspace, oldPath: string, op: () => Promise<string>): Promise<string> {
    let newPath = oldPath;
    await this.locked(async () => {
      newPath = await op();
      await this.refresh();
      this.remap(oldPath, newPath);
    });
    return newPath;
  },

  async saveUnder(this: Workspace, path: string): Promise<boolean> {
    for (const t of this.tabs) {
      if (t.kind === "note" && (t.path === path || t.path.startsWith(path + "/")) && !(await this.saveAll(t.id))) return false;
    }
    return vaciarLienzos(path);
  },

  applyTitle(this: Workspace, tab: Tab, name: string) {
    // CodeMirror normaliza CRLF: los offsets deben salir de su documento.
    const view = tab.id === this.activeId ? this.view : null;
    const r = replaceTitle(view ? view.state.doc.toString() : tab.content, name);
    if (!r) return;
    tab.sync = true;
    if (view) {
      view.dispatch({ changes: { from: r.from, to: r.to, insert: r.text } });
    } else {
      tab.content = r.newDoc;
      tab.dirty = true;
      this.editorStates.delete(tab.id);
      void this.saveNow(tab.id);
    }
  },

  async renameEntry(this: Workspace, n: Node) {
    const current = n.is_dir ? n.name : n.name.replace(/\.md$/, "");
    const raw = await this.ask(t("Renombrar «{nombre}»", { nombre: current }), "", current);
    if (!raw) return;
    const name = sanitizeName(raw);
    if (!name || name === current) return;
    await this.run(async () => {
      if (!(await this.saveUnder(n.path))) return;
      const newPath = await this.relocate(n.path, () => api.rename(n.path, name));
      if (n.is_dir || !isNote(n.path)) return;
      const t = this.tabByPath(newPath);
      const md = t ? t.content : await api.read(newPath);
      // El H1 solo se reescribe si coincidía con el nombre anterior.
      if (!titleMatches(md, n.path)) return;
      if (t) return this.applyTitle(t, name);
      const r = replaceTitle(md, name);
      if (r) await api.write(newPath, r.newDoc);
    });
  },

  async deleteEntry(this: Workspace, n: Node) {
    const label = n.is_dir ? n.name : n.name.replace(/\.md$/, "");
    const question = n.is_dir
      ? t("¿Mover la carpeta «{nombre}» y todo su contenido a la papelera?", { nombre: label })
      : isNote(n.path)
        ? t("¿Mover la nota «{nombre}» a la papelera?", { nombre: label })
        : t("¿Mover el archivo «{nombre}» a la papelera?", { nombre: label });
    if (!(await this.confirm(question, t("Mover a la papelera")))) return;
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
  },

  async newDir(this: Workspace, parent: { path: string; name: string }) {
    const name = await this.ask(t("Nueva carpeta en {nombre}", { nombre: parent.name }), t("Ej. {ejemplo}", { ejemplo: `${t("Parcial")} 1` }));
    if (!name) return;
    await this.run(async () => {
      await api.createDir(parent.path, name);
      await this.refresh();
    });
  },

  async newNote(this: Workspace, dir?: string) {
    const d = dir ?? this.targetDir;
    if (!d) return;
    const name = await this.ask(t("Nombre de la nota"), t("Ej. Cultivos iniciadores"));
    if (!name) return;
    await this.run(async () => {
      const p = await api.createNote(d, sanitizeName(name));
      await this.refresh();
      await this.open(p);
    });
  },

  async moveEntry(this: Workspace, path: string, destDir: string) {
    await this.run(async () => {
      if (!(await this.saveUnder(path))) return;
      this.expanded[destDir] = true;
      const isFile = this.nodesByPath.get(path)?.is_dir === false;
      const newPath = await this.relocate(path, () => api.move(path, destDir));
      let failed = "";
      if (newPath !== path) {
        const moved = isFile ? [newPath].filter(isNote) : this.notes.map((n) => n.path).filter((p) => p.startsWith(newPath + "/"));
        for (const note of moved) {
          // Una nota ilegible no impide ajustar las demás.
          try {
            await this.rebaseNoteLinks(path + note.slice(newPath.length), note, path, newPath);
          } catch (e) {
            failed = tError(e);
          }
        }
      }
      this.status = failed || t("Movido");
    });
  },

  /** Tras mover una nota, sus imágenes y enlaces relativos siguen apuntando al mismo fichero. */
  async rebaseNoteLinks(this: Workspace, oldPath: string, newPath: string, movedFrom: string, movedTo: string) {
    const t = this.tabByPath(newPath);
    const view = t && t.id === this.activeId ? this.view : null;
    const md = view ? view.state.doc.toString() : t ? t.content : await api.read(newPath);
    const changes = rebaseLinks(md, oldPath, newPath, movedFrom, movedTo);
    if (!changes.length) return;
    if (view) view.dispatch({ changes });
    else {
      const next = changes.reduceRight((s, c) => s.slice(0, c.from) + c.insert + s.slice(c.to), md);
      if (!t) return api.write(newPath, next);
      t.content = next;
      t.dirty = true;
      this.editorStates.delete(t.id);
    }
    await this.saveNow(t!.id);
  },

  async moveWithPicker(this: Workspace, path: string) {
    const dest = await this.pickFolder(path);
    if (dest) await this.moveEntry(path, dest);
  },

  setProperty(this: Workspace, key: string, value: string | string[] | null) {
    const tab = this.active;
    if (tab?.kind === "note") void this.editNote(tab.path, [[key, value]]);
  },

  /** Cambia propiedades del frontmatter de una nota, abierta o no. */
  async editNote(this: Workspace, path: string, props: [string, string | string[] | null][]) {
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
  },

  onFsChange(this: Workspace, paths: string[]) {
    this.fsBusy = this.fsBusy.then(() => this.handleFs(paths)).catch(() => {});
  },

  async handleFs(this: Workspace, paths: string[]) {
    await this.moving;
    if (!this.vaultRoot) return;
    await this.refresh().catch(() => {});
    // `paths` vacío: el vigilante perdió avisos y hay que revisarlo todo.
    if (!paths.length || paths.includes(`${this.vaultRoot}/.nuedu/favorites.json`)) {
      await this.favoriteSave;
      await this.loadFavorites();
    }
    for (const tab of [...this.tabs]) {
      if (tab.kind === "home") {
        if (!this.subjectById(tab.path.slice(HOME.length))) this.drop(tab.id);
        continue;
      }
      if (tab.kind === "file" && !this.nodesByPath.has(tab.path)) this.drop(tab.id);
      if (tab.kind !== "note") continue;
      if (paths.length && !paths.includes(tab.path)) continue;
      try {
        let saved: string, disk: string;
        // Si se guardó mientras se leía, lo leído puede ser anterior: se repite.
        do {
          await this.saveChains.get(tab.id);
          saved = tab.saved;
          disk = await api.read(tab.path);
        } while (saved !== tab.saved);
        if (disk === tab.saved) continue;
        if (disk === toDisk(tab)) {
          tab.saved = disk;
          tab.dirty = false;
        } else if (!tab.dirty) this.reloadFromDisk(tab, disk);
        else await this.saveNow(tab.id);
      } catch {
        if (!tab.dirty) this.drop(tab.id);
        else this.status = t("«{nombre}» se eliminó del disco; tienes cambios sin guardar", { nombre: tab.name });
      }
    }
    if (this.selectedDir && !findNode(this.tree, this.selectedDir)) this.selectedDir = null;
  },
};
