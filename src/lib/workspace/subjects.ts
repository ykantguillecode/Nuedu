// Métodos de `ws`: asignaturas y parciales.
import { api, type Node, type Parcial, type Subject } from "../api";
import { readProps } from "../frontmatter";
import { HOME, same, sanitizeName } from "./util";
import { t, tError } from "../i18n.svelte";
import { isNote } from "../fileKinds";
import type { Workspace } from "../workspace.svelte";

export const subjects = {
  async loadSubjects(this: Workspace) {
    if (this.subjectPending) return;
    try {
      const subjects = await api.subjectsGet();
      if (this.subjectPending) return;
      this.subjects = subjects;
      this.subjectBase = JSON.parse(JSON.stringify(subjects)) as Subject[];
      for (const t of this.tabs) {
        if (t.kind !== "home") continue;
        const s = this.subjectById(t.path.slice(HOME.length));
        if (s) t.name = s.nombre;
      }
    } catch (e) {
      this.status = tError(e);
    }
  },

  subjectById(this: Workspace, id: string) { return this.subjects.find((s) => s.id === id); },

  findSubject(this: Workspace, ref: string): Subject | undefined {
    const id = ref.startsWith(HOME) ? ref.slice(HOME.length) : ref;
    return this.subjectById(id) ?? this.subjects.find((s) => this.abs(s.carpeta) === ref);
  },

  /** Ruta absoluta de una `carpeta` relativa. */
  abs(this: Workspace, carpeta: string | null): string | null {
    return carpeta && this.vaultRoot ? `${this.vaultRoot}/${carpeta}` : null;
  },

  folderOf(this: Workspace, tabPath: string): string | null {
    return this.abs(this.subjectById(tabPath.slice(HOME.length))?.carpeta ?? null);
  },

  /** Notas de una asignatura; con `parcial` null, las que no tienen ninguno. */
  notesOf(this: Workspace, subjectId: string, parcial?: string | null): Node[] {
    return this.notes.filter((n) => n.subject === subjectId && (parcial === undefined || n.parcial === parcial));
  },

  /** Archivos que no son notas (PDF, imágenes, medios…) de una asignatura; null = de ninguna. */
  filesOf(this: Workspace, subjectId: string | null, parcial?: string | null): Node[] {
    return [...this.nodesByPath.values()].filter((n) => !n.is_dir && !isNote(n.name)
      && (n.subject ?? null) === subjectId && (parcial === undefined || (n.parcial ?? null) === parcial));
  },

  async saveSubjects(this: Workspace, subjects: Subject[]): Promise<boolean> {
    const plain = JSON.parse(JSON.stringify(subjects)) as Subject[];
    this.subjects = plain;
    this.subjectPending++;
    const result = this.subjectSave.then(async () => {
      let ok = true;
      try {
        this.subjectBase = await api.subjectsSet(plain, this.subjectBase);
      } catch (e) {
        this.status = tError(e);
        ok = false;
      }
      this.subjectPending--;
      await this.refresh().catch(() => {});
      return ok;
    });
    this.subjectSave = result;
    return result;
  },

  nameTaken(this: Workspace, nombre: string, except?: string) {
    return same(nombre, "ninguna") || this.subjects.some((s) => s.id !== except && [s.nombre, ...s.alias].some((n) => same(n, nombre)));
  },

  updateSubject(this: Workspace, id: string, patch: Partial<Omit<Subject, "id">>): Promise<boolean> {
    return this.saveSubjects(this.subjects.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  },

  /** Crea la asignatura y, salvo `conCarpeta: false`, asocia una carpeta con su nombre. Devuelve el id. */
  async createSubject(this: Workspace, nombre: string, conCarpeta = true): Promise<string | null> {
    nombre = nombre.trim();
    if (!this.vaultRoot || !nombre) return null;
    if (this.nameTaken(nombre)) { this.status = t("Ya existe la asignatura «{nombre}»", { nombre }); return null; }
    // Copia previa: sin subjects.json, crear la carpeta ya la derivaría como asignatura.
    const list = [...this.subjects];
    let carpeta: string | null = null;
    if (conCarpeta) {
      carpeta = sanitizeName(nombre);
      try {
        await api.createDir(this.vaultRoot, carpeta);
      } catch (e) {
        if (!String(e).includes("Ya existe")) { this.status = tError(e); return null; }
      }
    }
    const existing = list.find((s) => carpeta && s.carpeta === carpeta);
    if (existing) { this.status = t("La carpeta «{carpeta}» ya es de «{nombre}»", { carpeta, nombre: existing.nombre }); return null; }
    const id = crypto.randomUUID();
    const ok = await this.saveSubjects([...list, {
      id, nombre, alias: [], carpeta, color: "#0078d4", profesor: "", creditos: "", cuatrimestre: "",
      descripcion: "", parciales: [],
    }]);
    return ok ? id : null;
  },

  /** El nombre anterior queda como alias: las notas no se reescriben. */
  async renameSubject(this: Workspace, id: string, nombre: string): Promise<boolean> {
    nombre = nombre.trim();
    const s = this.subjectById(id);
    if (!s || !nombre || nombre === s.nombre) return false;
    if (this.nameTaken(nombre, id)) { this.status = t("Ya existe la asignatura «{nombre}»", { nombre }); return false; }
    const alias = [...s.alias.filter((a) => !same(a, nombre)), ...(same(s.nombre, nombre) ? [] : [s.nombre])];
    return this.updateSubject(id, { nombre, alias });
  },

  /** Solo quita la definición: notas y carpetas se quedan. */
  deleteSubject(this: Workspace, id: string): Promise<boolean> {
    const tab = this.tabByPath(HOME + id);
    if (tab) this.drop(tab.id);
    return this.saveSubjects(this.subjects.filter((s) => s.id !== id));
  },

  async addParcial(this: Workspace, subjectId: string, nombre: string, fecha = ""): Promise<string | null> {
    nombre = nombre.trim();
    const s = this.subjectById(subjectId);
    if (!s || !nombre) return null;
    if (same(nombre, "ninguno") || s.parciales.some((p) => same(p.nombre, nombre))) {
      this.status = t("Ya existe «{nombre}»", { nombre });
      return null;
    }
    const id = crypto.randomUUID();
    const ok = await this.updateSubject(subjectId, { parciales: [...s.parciales, { id, nombre, fecha, carpeta: null }] });
    return ok ? id : null;
  },

  async updateParcial(this: Workspace, subjectId: string, parcialId: string, patch: Partial<Omit<Parcial, "id">>): Promise<boolean> {
    const s = this.subjectById(subjectId);
    const old = s?.parciales.find((p) => p.id === parcialId);
    if (!s || !old) return false;
    const nombre = patch.nombre?.trim();
    if (patch.nombre !== undefined && (!nombre || same(nombre, "ninguno")
      || s.parciales.some((p) => p.id !== parcialId && same(p.nombre, nombre)))) {
      this.status = t("Nombre de parcial no válido o repetido");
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
  },

  deleteParcial(this: Workspace, subjectId: string, parcialId: string): Promise<boolean> {
    const s = this.subjectById(subjectId);
    if (!s) return Promise.resolve(false);
    return this.updateSubject(subjectId, { parciales: s.parciales.filter((p) => p.id !== parcialId) });
  },

  /**
   * Asigna una nota editando su frontmatter (no mueve el archivo).
   * subjectId: id, null = ninguna, undefined = la de la carpeta.
   * parcialId: id, null = ninguno, undefined = el de la carpeta.
   */
  async assignNote(this: Workspace, path: string, subjectId: string | null | undefined, parcialId?: string | null) {
    const s = subjectId ? this.subjectById(subjectId) : undefined;
    if (subjectId && !s) return;
    const asignatura = subjectId === null ? "ninguna" : s?.nombre ?? null;
    const parcial = parcialId === null ? "ninguno" : s?.parciales.find((p) => p.id === parcialId)?.nombre ?? null;
    await this.run(async () => {
      await this.editNote(path, [["asignatura", asignatura], ["parcial", parcial]]);
      await this.refresh();
    });
  },

  /** Nota nueva dentro de una asignatura (y parcial), tenga o no carpeta. */
  async newSubjectNote(this: Workspace, subjectId: string, parcialId?: string) {
    const s = this.subjectById(subjectId);
    if (!s || !this.vaultRoot) return;
    const p = s.parciales.find((x) => x.id === parcialId);
    const name = await this.ask(t("Nombre de la nota"), t("Ej. Cultivos iniciadores"));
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
  },

  async newSubject(this: Workspace) {
    if (!this.vaultRoot) return;
    const name = await this.ask(t("Nombre de la asignatura"), t("Ej. Ingeniería Genética"));
    if (!name) return;
    const id = await this.createSubject(name);
    if (id) this.openHome(id);
  },
};
