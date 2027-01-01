import type { Node, Subject, VaultConfig } from "./api";
import type { EditorState } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import type { MenuItem } from "./menu";
import { lastSeg } from "./workspace/util";
import { tError } from "./i18n.svelte";
import { session } from "./workspace/session";
import { tabs } from "./workspace/tabs";
import { files } from "./workspace/files";
import { subjects } from "./workspace/subjects";
import { imports } from "./workspace/imports";
import { exports } from "./workspace/exports";
import { dialogs } from "./workspace/dialogs";

export { titleOf, sanitizeName, findNode, collectNotes, countNotes } from "./workspace/util";

export type TabKind = "note" | "home" | "file" | "repaso" | "examen" | "plugin";
// `saved`: último contenido conocido en disco. `sync`: el H1 sigue al nombre del archivo.
// Las pestañas "home" tienen path `asignatura:<id>`; las virtuales, `repaso:<ámbito>`,
// `examen:<ámbito>` y `plugin:<id>`.
export type Tab = {
  id: number; path: string; name: string; content: string; dirty: boolean; kind: TabKind;
  saved: string; sync: boolean;
  /** Fin de línea del fichero; el editor trabaja siempre en LF. */
  eol?: "\n" | "\r\n";
};

export type Mode = "subjects" | "files" | "search" | "favorites" | "tags";

export type SessionState = {
  tabs: { path: string; kind: TabKind }[];
  active: string | null;
  selectedDir: string | null;
  expanded: string[];
  sideWidth: number;
  showSide: boolean;
};

export type Dialog = {
  kind: "prompt" | "confirm";
  label: string;
  placeholder: string;
  initial: string;
  okText: string;
  resolve: (v: string | boolean | null) => void;
};

// El estado vive aquí; los métodos, por dominio en ./workspace/.
type Methods = typeof session & typeof tabs & typeof files & typeof subjects & typeof imports & typeof exports & typeof dialogs;
export interface Workspace extends Methods {}

export class Workspace {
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
  mode = $state<Mode>("subjects");
  showProps = $state(true);
  /** Sección abierta de Ajustes; null = cerrado. */
  settings = $state<string | null>(null);
  status = $state("");
  /** Último `status` que fue un error: la barra de estado lo destaca mientras siga a la vista. */
  errorText = $state("");
  dialog = $state<Dialog | null>(null);
  /** Diálogos que esperan a que se conteste el actual. */
  dialogQueue: Dialog[] = [];
  /** Texto por guardar: abre `CaptureModal`. */
  capture = $state<{ titulo: string; texto: string; fuente?: string; aviso?: string | null; lienzo?: string } | null>(null);
  /** Abre `PaperModal`, con la carpeta de destino. */
  paper = $state<{ dir: string | null } | null>(null);
  /** Última pestaña de nota activa (para insertar desde el visor). */
  lastNoteId = $state<number | null>(null);
  menu = $state<{ x: number; y: number; items: MenuItem[]; bar?: number } | null>(null);
  /** A dónde vuelve el foco al cerrar un menú, y la selección que tenía. */
  focusBack: HTMLElement | null = null;
  rangeBack: Range | null = null;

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
  notes = $derived.by(() => [...this.nodesByPath.values()].filter((n) => !n.is_dir && /\.md$/i.test(n.name)));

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
  /** Asignaturas tal como están en disco. */
  subjectBase: Subject[] = [];
  /** favorites.json ilegible: no se sobrescribe. */
  favoritesBroken = false;
  /** Sesión a no guardar mientras no cambie: la del disco no se pudo recuperar. */
  unreadSession: string | null = null;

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

  fail(message: string) {
    this.status = this.errorText = message;
  }

  async run(fn: () => Promise<void>) {
    try { await fn(); } catch (e) { this.fail(tError(e)); }
  }
}

Object.assign(Workspace.prototype, session, tabs, files, subjects, imports, exports, dialogs);

export const ws = new Workspace();
