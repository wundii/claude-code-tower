// All files of a session's project as a tree (spec 0028, PF3 to PF8). The core reads it folder
// by folder: only the open ones are known here, the others are read when the user opens them.

import type { Bridge, ProjectEntry } from './bridge';

/** One row of the tree, top to bottom. */
export interface ProjectRow {
  entry: ProjectEntry;
  depth: number;
}

/** The folders a path lies in, the outermost first: `a/b/c.rs` lies in `a` and `a/b`. */
function foldersOf(path: string): string[] {
  const parts = path.split('/').slice(0, -1);

  return parts.map((_, index) => parts.slice(0, index + 1).join('/'));
}

/** Every path once, in their order. */
function once(paths: string[]): string[] {
  return paths.filter((path, index) => paths.indexOf(path) === index);
}

export class ProjectTreeState {
  /** The project is in a Git repository: only then can files be ignored. */
  inRepository = $state(false);
  /** `false` until the project folder was read. */
  loaded = $state(false);

  /** What lies in each folder that was read, by its path. The empty one is the project. */
  #folders = $state.raw<Readonly<Record<string, ProjectEntry[]>>>({});
  #open = $state.raw<readonly string[]>([]);

  /** The open folders of each session, for when it is shown again. */
  readonly #openOf: Record<string, readonly string[]> = {};
  readonly #bridge: Bridge;
  #sessionId: string | null = null;

  constructor(bridge: Bridge) {
    this.#bridge = bridge;
  }

  /** The files and folders that are to be seen. */
  readonly rows: ProjectRow[] = $derived(this.#rowsIn('', 0));

  /** The folders that are open, each named from the project folder on. */
  get openFolders(): readonly string[] {
    return this.#open;
  }

  isOpen(path: string): boolean {
    return this.#open.includes(path);
  }

  /** What is known of the file or folder, or `null` if its folder was not read or lacks it. */
  entryOf(path: string): ProjectEntry | null {
    const folder = foldersOf(path).at(-1) ?? '';

    return this.#folders[folder]?.find((entry) => entry.path === path) ?? null;
  }

  /** The tree of another session, with the folders open that were open there before. */
  show(sessionId: string): void {
    this.#sessionId = sessionId;
    this.#folders = {};
    this.#open = this.#openOf[sessionId] ?? [];
    this.loaded = false;
  }

  /** Reads the project folder and all open ones, and the folder `file` lies in. */
  async load(withIgnored: boolean, file: string | null = null): Promise<void> {
    const around = file === null ? [] : foldersOf(file);
    await this.#read(once(['', ...this.#open, ...around]), withIgnored);
  }

  /** Opens or closes a folder. */
  async toggle(path: string, withIgnored: boolean): Promise<void> {
    if (this.isOpen(path)) {
      this.#setOpen(this.#open.filter((open) => open !== path));
      return;
    }

    const sessionId = this.#sessionId;
    await this.#read([path], withIgnored);
    if (this.#sessionId === sessionId) this.openTo(`${path}/`);
  }

  /** Opens all folders on the way to the file. Those that share a row with another, too: they
   *  get rows of their own as soon as something else lies in them. */
  openTo(path: string): void {
    this.#setOpen(once([...this.#open, ...foldersOf(path)]));
  }

  #setOpen(open: readonly string[]): void {
    this.#open = open;
    if (this.#sessionId !== null) this.#openOf[this.#sessionId] = open;
  }

  async #read(paths: string[], withIgnored: boolean): Promise<void> {
    const sessionId = this.#sessionId;
    if (sessionId === null) return;

    const tree = await this.#bridge.loadProjectTree(sessionId, paths, withIgnored);
    // Another session may be shown by now.
    if (this.#sessionId !== sessionId) return;

    const before = Object.entries(this.#folders).filter(([path]) => !paths.includes(path));
    const read = (tree?.folders ?? []).map(({ path, entries }) => [path, entries] as const);
    this.#folders = Object.fromEntries([...before, ...read]);
    this.inRepository = tree?.inRepository ?? false;
    this.loaded = true;
  }

  #rowsIn(folder: string, depth: number): ProjectRow[] {
    return (this.#folders[folder] ?? []).flatMap((entry) => [
      { entry, depth },
      ...(entry.kind === 'folder' && this.isOpen(entry.path)
        ? this.#rowsIn(entry.path, depth + 1)
        : []),
    ]);
  }
}
