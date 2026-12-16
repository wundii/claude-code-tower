// The files of one session as the dialog shows them: the list, which file is selected, how
// it differs from the last commit or from where the branch began, and the question before a
// change is discarded. All of it comes from the core; the core also decides what can be
// discarded.

import type { Bridge, FileDiff, GitState, Session, SessionFile } from './bridge';

/** What the list is narrowed to: what the branch changed, what is not committed, and what the
 *  session changed or read. */
export type FileFilter = 'branch' | 'uncommitted' | 'changed' | 'read';

/** Until the user picks one, the first of these filters with a file is used. */
const FIRST_FILTERS: FileFilter[] = ['uncommitted', 'changed', 'branch', 'read'];

/** What Git says of a file that differs from the last commit and is not ignored. */
const UNCOMMITTED: GitState[] = ['modified', 'added', 'untracked', 'deleted'];

/** The session is not known to have touched the file; only Git names it. */
export function byGitOnly(file: SessionFile): boolean {
  return file.actions.length === 0;
}

/** The session only read the file. */
export function onlyRead(file: SessionFile): boolean {
  return !byGitOnly(file) && file.actions.every((action) => action === 'read');
}

export function passes(file: SessionFile, filter: FileFilter): boolean {
  switch (filter) {
    case 'branch':
      return file.branch !== null;
    case 'uncommitted':
      return UNCOMMITTED.includes(file.git ?? 'unchanged');
    case 'read':
      return onlyRead(file);
    case 'changed':
      return !byGitOnly(file) && !onlyRead(file);
  }
}

export class SessionFilesState {
  /** The session whose files are shown, or `null` if the dialog is closed. */
  sessionId = $state<string | null>(null);
  /** The name of the session for the dialog's title. */
  title = $state('');
  /** The folder of the session's project, where the viewer and the editor start. */
  projectPath = $state<string | null>(null);
  list = $state<SessionFile[]>([]);
  /** The branch the current one began at, or `null` if it has no start. */
  branchStart = $state<string | null>(null);
  /** `false` while the list is on its way. */
  loaded = $state(false);
  /** Claude is working in the session, so nothing can be discarded right now. */
  atWork = $state(false);
  /** Files Git ignores are listed too. They are left out until the user asks for them. */
  showIgnored = $state(false);
  selectedPath = $state<string | null>(null);
  /** How the selected file differs: `undefined` while on its way, `null` if Git cannot say. */
  diff = $state<FileDiff | null | undefined>(undefined);
  /** The diff starts where the branch began instead of at the last commit. */
  sinceBranch = $state(false);
  /** The file whose change the user is asked to discard, or `null`. */
  asking = $state<SessionFile | null>(null);

  /** The filter in use since the user picked it or a file in it. */
  #picked = $state<FileFilter | null>(null);

  readonly #bridge: Bridge;
  readonly #reportError: () => void;
  /** The state the session had when its files were last read. */
  #seenState: Session['state'] | null = null;
  /** Counts the diffs asked for: only the last one is shown. */
  #asked = 0;

  /** `reportError` is called when a change could not be discarded. */
  constructor(bridge: Bridge, reportError: () => void = () => {}) {
    this.#bridge = bridge;
    this.#reportError = reportError;
  }

  /** The files that are listed: all of them, or all but the ones Git ignores. */
  get shown(): SessionFile[] {
    return this.showIgnored ? this.list : this.list.filter((file) => file.git !== 'ignored');
  }

  /** What the list is narrowed to. */
  get filter(): FileFilter {
    if (this.#picked !== null && (this.#picked !== 'branch' || this.branchStart !== null)) {
      return this.#picked;
    }
    return FIRST_FILTERS.find((filter) => this.countOf(filter) > 0) ?? 'changed';
  }

  /** The files the filter lets through. */
  get listed(): SessionFile[] {
    return this.shown.filter((file) => passes(file, this.filter));
  }

  countOf(filter: FileFilter): number {
    return this.shown.filter((file) => passes(file, filter)).length;
  }

  /** How many files Git ignores. */
  get ignoredCount(): number {
    return this.list.filter((file) => file.git === 'ignored').length;
  }

  get selected(): SessionFile | null {
    return this.list.find((file) => file.path === this.selectedPath) ?? null;
  }

  /** Shows the files of the session, with the first one of the filter selected. */
  async open(session: Session, title: string): Promise<void> {
    this.sessionId = session.id;
    this.title = title;
    this.projectPath = session.projectPath;
    this.list = [];
    this.branchStart = null;
    this.#picked = null;
    this.loaded = false;
    this.atWork = false;
    this.selectedPath = null;
    this.diff = undefined;
    this.asking = null;
    this.#seenState = session.state;

    await this.#load();
  }

  /** The session changed. If it is the one shown and it began or ended work, its files are
   *  read again: the work may have touched more, and discarding depends on it. */
  async sessionChanged(session: Session): Promise<void> {
    if (session.id !== this.sessionId || session.state === this.#seenState) return;

    this.#seenState = session.state;
    await this.#load();
  }

  /** Reads the files again, as they may have changed outside the session, e.g. by hand. */
  async refresh(): Promise<void> {
    await this.#load();
    await this.#settle();
  }

  /** Narrows the list. The selected file stays if it is still listed. */
  async choose(filter: FileFilter): Promise<void> {
    this.#picked = filter;
    await this.#settle();
  }

  /** The user picks a file of the list. */
  async pick(path: string): Promise<void> {
    this.#picked = this.filter;
    await this.select(path, this.filter === 'branch');
  }

  /** Selects a file from elsewhere, with a filter that lists it. */
  async reveal(path: string): Promise<void> {
    const file = this.list.find((candidate) => candidate.path === path);
    if (file === undefined) return;

    if (file.git === 'ignored') this.showIgnored = true;
    if (!passes(file, this.filter)) {
      this.#picked = onlyRead(file) ? 'read' : byGitOnly(file) ? 'uncommitted' : 'changed';
    }
    await this.pick(path);
  }

  /** Selects a file and compares it with the last commit or with the start of the branch. */
  async select(path: string, sinceBranch = false): Promise<void> {
    const sessionId = this.sessionId;
    if (sessionId === null) return;

    // What is shown stays until the same comparison was made anew.
    if (this.selectedPath !== path || this.sinceBranch !== sinceBranch) this.diff = undefined;
    this.selectedPath = path;
    this.sinceBranch = sinceBranch;
    this.#asked += 1;
    const asked = this.#asked;

    const diff = await this.#bridge.loadFileDiff(sessionId, path, sinceBranch);
    // The user may have closed the dialog or picked another file in the meantime.
    if (this.sessionId !== sessionId || this.#asked !== asked) return;

    this.diff = diff;
  }

  /** Asks the user whether the change of the file is to be discarded. */
  askDiscard(file: SessionFile): void {
    this.asking = file;
  }

  cancelDiscard(): void {
    this.asking = null;
  }

  /** The user said yes: the core puts the file back, then the list is read again. */
  async confirmDiscard(): Promise<void> {
    const sessionId = this.sessionId;
    const file = this.asking;
    this.asking = null;
    if (sessionId === null || file === null) return;

    try {
      await this.#bridge.discardFileChange(sessionId, file.path);
    } catch {
      this.#reportError();
    }
    if (this.sessionId === sessionId) await this.#load();
  }

  close(): void {
    this.sessionId = null;
    this.asking = null;
  }

  /** Reads the list, keeps the selected file if it is still there, and reads its diff. */
  async #load(): Promise<void> {
    const sessionId = this.sessionId;
    if (sessionId === null) return;

    const files = await this.#bridge.loadSessionFiles(sessionId);
    if (this.sessionId !== sessionId) return;

    this.list = files?.files ?? [];
    this.branchStart = files?.branchStart ?? null;
    this.atWork = files?.atWork ?? false;
    this.loaded = true;

    if (this.selected === null) {
      await this.#settle();
    } else {
      await this.select(this.selected.path, this.sinceBranch && this.branchStart !== null);
    }
  }

  /** Selects a file the filter lists, the one selected before if it can be. */
  async #settle(): Promise<void> {
    const sinceBranch = this.filter === 'branch';
    const kept = this.listed.find((file) => file.path === this.selectedPath);
    if (kept && this.sinceBranch === sinceBranch) return;

    const next = kept ?? this.listed.at(0);
    if (next) {
      await this.select(next.path, sinceBranch);
    } else {
      this.selectedPath = null;
    }
  }
}
