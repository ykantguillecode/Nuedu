// Métodos de `ws`: pestañas y guardado.
import { api, type Subject } from "../api";
import { external } from "../external";
import { isNote } from "../fileKinds";
import { t, tError } from "../i18n.svelte";
import { lastSeg, stem, HOME, titleMatches, noteTab, eolOf, toDisk } from "./util";
import type { Workspace, Tab } from "../workspace.svelte";

export const tabs = {
  async open(this: Workspace, path: string) {
    // Lo que no es una nota va al visor: nunca se lee como texto.
    if (!isNote(path)) return this.openView("file", path, lastSeg(path));
    await this.run(async () => {
      let tab = this.tabByPath(path);
      if (!tab) {
        const content = await api.read(path);
        // Otra llamada pudo abrirla mientras se leía.
        if (!this.tabByPath(path)) this.tabs.push(noteTab(this.nextId++, path, content));
        tab = this.tabByPath(path)!;
      }
      this.activeId = tab.id;
      if (this.compact) this.showSide = false;
    });
  },

  homeTab(this: Workspace, s: Subject): Tab {
    return { id: this.nextId++, path: HOME + s.id, name: s.nombre, content: "", saved: "", dirty: false, sync: false, kind: "home" };
  },

  /** Acepta id, `asignatura:<id>` o la carpeta (absoluta) asociada. */
  openHome(this: Workspace, ref: string) {
    const s = this.findSubject(ref);
    if (!s) { this.status = t("Esa carpeta no es una asignatura"); return; }
    let tab = this.tabByPath(HOME + s.id);
    if (!tab) {
      this.tabs.push(this.homeTab(s));
      tab = this.tabByPath(HOME + s.id)!;
    }
    this.activeId = tab.id;
    if (this.compact) this.showSide = false;
  },

  /** Pestaña sin texto editable (archivo, repaso, examen o plugin); una por ruta. */
  openView(this: Workspace, kind: "file" | "repaso" | "examen" | "plugin", path: string, name: string) {
    let tab = this.tabByPath(path);
    if (!tab) {
      this.tabs.push({ id: this.nextId++, path, name, content: "", saved: "", dirty: false, sync: false, kind });
      tab = this.tabByPath(path)!;
    }
    this.activeId = tab.id;
    if (this.compact) this.showSide = false;
  },

  setContent(this: Workspace, id: number, text: string) {
    const tab = this.byId(id);
    if (!tab || tab.kind !== "note") return;
    tab.content = text;
    tab.dirty = true;
    this.status = t("Editando…");
    clearTimeout(this.saveTimers.get(id));
    this.saveTimers.set(id, setTimeout(() => this.saveNow(id), 600));
    clearTimeout(this.titleTimers.get(id));
    this.titleTimers.set(id, setTimeout(() => this.flushTitle(id), 1500));
  },

  /** Ejecuta ya el renombrado por título pendiente, si lo hay. */
  async flushTitle(this: Workspace, id: number) {
    if (!this.titleTimers.has(id)) return;
    clearTimeout(this.titleTimers.get(id));
    this.titleTimers.delete(id);
    await this.syncTitle(id);
  },

  /** Guardados encadenados por pestaña; false si no se pudo escribir. */
  saveNow(this: Workspace, id: number): Promise<boolean> {
    clearTimeout(this.saveTimers.get(id));
    this.saveTimers.delete(id);
    const prev = this.saveChains.get(id) ?? Promise.resolve(true);
    const next = prev.then(() => this.write(id));
    this.saveChains.set(id, next);
    return next;
  },

  /** Guarda hasta que no queden cambios (se puede teclear durante una escritura). */
  async saveAll(this: Workspace, id: number): Promise<boolean> {
    do {
      if (!(await this.saveNow(id))) return false;
    } while (this.byId(id)?.dirty);
    return true;
  },

  async write(this: Workspace, id: number): Promise<boolean> {
    await this.moving;
    const tab = this.byId(id);
    if (!tab || tab.kind !== "note" || !tab.dirty) return true;
    const snapshot = tab.content;
    try {
      const text = toDisk(tab, snapshot);
      let conflict = "";
      // Comparar y escribir ocurre en Rust; si el disco cambió, se copia y se reintenta.
      let res = await api.saveNote(tab.path, tab.saved, text);
      while (res.estado === "conflicto") {
        conflict = await this.writeConflict(tab.path, res.disco);
        tab.saved = res.disco;
        res = await api.saveNote(tab.path, tab.saved, text);
      }
      tab.saved = text;
      if (tab.content === snapshot) tab.dirty = false;
      this.status = conflict
        ? t("«{nombre}» cambió fuera de Nuedu: la otra versión está en «{copia}»", { nombre: tab.name, copia: conflict })
        : t("Guardado");
      if (conflict) await this.refresh().catch(() => {});
      return true;
    } catch (e) {
      this.status = t("No se pudo guardar «{nombre}»: {error}", { nombre: tab.name, error: tError(e) });
      // Reintento, salvo que ya haya otro guardado programado (o se cerrase la pestaña).
      if (this.byId(id) && !this.saveTimers.has(id)) this.saveTimers.set(id, setTimeout(() => this.saveNow(id), 5000));
      return false;
    }
  },

  async writeConflict(this: Workspace, path: string, content: string): Promise<string> {
    const dir = path.slice(0, path.lastIndexOf("/"));
    for (let i = 1; ; i++) {
      const name = `${stem(path)} (${t("conflicto")}${i > 1 ? ` ${i}` : ""})`;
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
  },

  async close(this: Workspace, id: number) {
    await this.flushTitle(id);
    if (!(await this.saveAll(id))) {
      const tab = this.byId(id);
      if (!tab || !(await this.confirm(t("No se pudo guardar «{nombre}». ¿Cerrar y perder los cambios?", { nombre: tab.name }), t("Descartar cambios")))) return;
    }
    this.drop(id);
  },

  /** Quita la pestaña sin guardar. */
  drop(this: Workspace, id: number) {
    clearTimeout(this.saveTimers.get(id));
    clearTimeout(this.titleTimers.get(id));
    this.saveTimers.delete(id);
    this.titleTimers.delete(id);
    this.saveChains.delete(id);
    const i = this.tabs.findIndex((t) => t.id === id);
    if (i < 0) return;
    this.tabs.splice(i, 1);
    this.editorStates.delete(id);
    if (this.activeId === id) this.activeId = this.tabs[Math.min(i, this.tabs.length - 1)]?.id ?? null;
  },

  async closeOthers(this: Workspace, id: number) {
    for (const t of [...this.tabs]) if (t.id !== id) await this.close(t.id);
    this.activeId = id;
  },

  async closeAll(this: Workspace) {
    for (const t of [...this.tabs]) await this.close(t.id);
  },

  cycle(this: Workspace, dir: 1 | -1) {
    const n = this.tabs.length;
    if (n < 2) return;
    const i = this.tabs.findIndex((t) => t.id === this.activeId);
    this.activeId = this.tabs[(i + dir + n) % n].id;
  },

  reloadFromDisk(this: Workspace, tab: Tab, text: string) {
    tab.content = text;
    tab.saved = text;
    tab.eol = eolOf(text);
    tab.dirty = false;
    tab.sync = titleMatches(text, tab.path);
    if (tab.id === this.activeId && this.view) {
      this.view.dispatch({
        changes: { from: 0, to: this.view.state.doc.length, insert: text },
        annotations: [external.of(true)],
      });
    } else {
      this.editorStates.delete(tab.id);
    }
    this.status = t("«{nombre}» se actualizó desde el disco", { nombre: tab.name });
  },
};
