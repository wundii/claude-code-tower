// The files of one session as the dialog shows them: the list, which file is selected, how
// it differs from the last commit or from where the branch began, and the question before a
// change is discarded. All of it comes from the core; the core also decides what can be
// discarded.

import type { Bridge, FileDiff, GitState, Session, SessionFile } from './bridge';
import { FileViewState, type PdfNews } from './fileView.svelte';
import { ProjectTreeState } from './projectTree.svelte';

/** What the list is narrowed to: what the branch changed, what is not committed, and what the
 *  session changed or read. `project` is the whole project folder, file by file. */
export type FileFilter = 'branch' | 'uncommitted' | 'changed' | 'read' | 'project';

/** Until the user picks one, the first of these filters with a file is used, or else the project. */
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
    case 'project':
      // Its files come from the tree, not from the list.
      return false;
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
  /** Whether the user chose the selected file, and not the list by being first. Only such a
   *  file goes along into the project (spec 0028, PF4). */
  #chosen = false;

  /** All files of the project, for the filter of that name. */
  readonly tree: ProjectTreeState;
  /** What the file picked in the tree holds. */
  readonly content: FileViewState;
  /** The detail of a file of the tree shows how it differs instead of what it holds. */
  showDiff = $state(false);
  /** The detail of a file the session touched shows what it holds instead of how it differs. */
  showContent = $state(false);

  readonly #bridge: Bridge;
  /** What the core was last told to watch, to tell it only what changes. */
  #watched = '';
  readonly #reportError: () => void;
  /** The state the session had when its files were last read. */
  #seenState: Session['state'] | null = null;
  /** Counts the diffs asked for: only the last one is shown. */
  #asked = 0;

  /** `reportError` is called when a change could not be discarded, `tell` with what became of
   *  a file of a PDF. */
  constructor(
    bridge: Bridge,
    reportError: () => void = () => {},
    tell: (news: PdfNews) => void = () => {},
  ) {
    this.#bridge = bridge;
    this.#reportError = reportError;
    this.tree = new ProjectTreeState(bridge);
    this.content = new FileViewState(bridge, tell);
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
    const first = FIRST_FILTERS.find((filter) => this.countOf(filter) > 0);

    return first ?? (this.loaded ? 'project' : 'uncommitted');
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

  /** The file picked in the tree differs from the last commit, so there is a diff to show. */
  get differs(): boolean {
    const path = this.#inProject(this.selectedPath);
    const git = path === null ? null : (this.tree.entryOf(path)?.git ?? null);

    return git !== null && UNCOMMITTED.includes(git);
  }

  /** Shows the files of the session, with the first one of the filter selected. */
  async open(session: Session, title: string): Promise<void> {
    this.sessionId = session.id;
    this.title = title;
    this.projectPath = session.projectPath;
    this.list = [];
    this.branchStart = null;
    this.#picked = null;
    this.#chosen = false;
    this.loaded = false;
    this.atWork = false;
    this.selectedPath = null;
    this.diff = undefined;
    this.asking = null;
    this.#seenState = session.state;
    this.showDiff = false;
    this.showContent = false;
    this.content.clear();
    this.tree.show(session.id);

    await this.#load();
  }

  /** The session changed. If it is the one shown and it began or ended work, its files are
   *  read again: the work may have touched more, and discarding depends on it. */
  async sessionChanged(session: Session): Promise<void> {
    if (session.id !== this.sessionId || session.state === this.#seenState) return;

    this.#seenState = session.state;
    await this.#load();
  }

  /**
   * Tells the core which folders to watch (spec 0043, BA3 and BA6): the open ones of the
   * project's tree while it is `seen`, none otherwise. The core says when something in them
   * changes; who listens reads the files again.
   */
  watch(seen: boolean): void {
    const sessionId = seen && this.filter === 'project' ? this.sessionId : null;
    const folders = sessionId === null ? [] : [...this.tree.openFolders];
    const watched = sessionId === null ? '' : [sessionId, ...folders].join('\n');
    if (watched === this.#watched) return;

    this.#watched = watched;
    // A core that cannot watch leaves the tree as up to date as it was before.
    void this.#bridge.watchProjectFolders(sessionId, folders).catch(() => {});
  }

  /** Reads the files again, as they may have changed outside the session, e.g. by hand. */
  async refresh(): Promise<void> {
    await this.#load();
    if (this.filter !== 'project') await this.#settle();
  }

  /** Narrows the list. The selected file stays if it is still listed. */
  async choose(filter: FileFilter): Promise<void> {
    this.#picked = filter;
    if (filter === 'project' && !this.#chosen) this.#forgetSelected();
    if (filter === 'project') await this.#settleInProject(true);
    else await this.#settle();
  }

  /** Lists the files Git ignores, too, or leaves them out again. */
  async toggleIgnored(): Promise<void> {
    this.showIgnored = !this.showIgnored;
    if (this.filter === 'project') await this.#settleInProject(false);
  }

  /** Opens or closes a folder of the project. */
  async toggleFolder(path: string): Promise<void> {
    await this.tree.toggle(path, this.showIgnored);
  }

  /** The user picks a file of the project, named from its folder on. */
  async pickInProject(path: string): Promise<void> {
    this.#picked = 'project';
    this.#chosen = true;
    this.#startAt(path);
    await this.#showContent();
  }

  /** Shows a file of the project from elsewhere, with the tree open down to it, and begins at
   *  the line if one is given. */
  async openInProject(path: string, line: number | null = null): Promise<void> {
    const sessionId = this.sessionId;
    this.#picked = 'project';
    this.#chosen = true;
    this.#startAt(path);
    this.showDiff = false;
    this.tree.openTo(path);
    const content = this.content.open(
      `${this.projectPath}/${path}`,
      this.projectPath,
      line === null ? null : { from: line, lines: [] },
    );
    await this.tree.load(this.showIgnored);
    await content;
    if (this.sessionId === sessionId) await this.#showDiffOfSelected();
  }

  /** The user picks a file of the list. */
  async pick(path: string): Promise<void> {
    this.#picked = this.filter;
    this.#chosen = true;
    await this.select(path, this.filter === 'branch');
    await this.#followContent();
  }

  /** Shows what the file the session touched holds, or how it differs again. */
  async toggleContent(show: boolean): Promise<void> {
    this.showContent = show;
    await this.#followContent();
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

    if (this.filter === 'project') {
      await this.#settleInProject(false);
    } else if (this.selected === null) {
      await this.#settle();
    } else {
      await this.select(this.selected.path, this.sinceBranch && this.branchStart !== null);
      await this.#followContent();
    }
  }

  /** Selects a file the filter lists, the one selected before if it can be. */
  async #settle(): Promise<void> {
    const sinceBranch = this.filter === 'branch';
    const kept = this.listed.find((file) => file.path === this.selectedPath);
    // Without a diff the file was picked among all of the project.
    if (kept && this.sinceBranch === sinceBranch && this.diff !== undefined) return;

    const next = kept ?? this.listed.at(0);
    if (!kept) this.#chosen = false;
    if (next) {
      await this.select(next.path, sinceBranch);
      await this.#followContent();
    } else {
      this.selectedPath = null;
    }
  }
  /** Reads what the selected file of the list holds, if that is what its detail shows. */
  async #followContent(): Promise<void> {
    const path = this.selectedPath;
    if (!this.showContent || this.filter === 'project' || path === null) return;

    if (this.content.path === path) await this.content.reload();
    else await this.content.open(path, this.projectPath);
  }

  /** Nothing is selected any more. */
  #forgetSelected(): void {
    this.selectedPath = null;
    this.diff = undefined;
    this.content.clear();
  }

  /** The path from the project folder on, or `null` if the file lies elsewhere. */
  #inProject(path: string | null): string | null {
    const folder = `${this.projectPath}/`;

    return path?.startsWith(folder) ? path.slice(folder.length) : null;
  }

  /** Another file of the project is selected: it begins with what it holds. */
  #startAt(path: string): void {
    const whole = `${this.projectPath}/${path}`;
    if (this.selectedPath !== whole) {
      this.diff = undefined;
      this.showDiff = false;
    }
    this.selectedPath = whole;
  }

  /** Reads the tree again and keeps the selected file if it is in there. `reveal` opens the
   *  folders down to it. */
  async #settleInProject(reveal: boolean): Promise<void> {
    const sessionId = this.sessionId;
    const path = this.#inProject(this.selectedPath);
    await this.tree.load(this.showIgnored, path);
    // The user may have gone on while the tree was read.
    if (this.sessionId !== sessionId || this.filter !== 'project') return;
    if (path !== this.#inProject(this.selectedPath)) return;

    if (path === null || this.tree.entryOf(path)?.kind !== 'file') {
      this.selectedPath = null;
      this.content.clear();
      return;
    }
    if (reveal) {
      this.tree.openTo(path);
      this.showDiff = false;
    }
    await this.#showContent();
  }

  /** Reads what the selected file holds, or whether that has changed, and how it differs. */
  async #showContent(): Promise<void> {
    const path = this.selectedPath;
    if (path === null) return;

    if (this.content.path === path) await this.content.reload();
    else await this.content.open(path, this.projectPath);
    if (this.selectedPath === path) await this.#showDiffOfSelected();
  }

  async #showDiffOfSelected(): Promise<void> {
    if (this.selectedPath !== null && this.differs) await this.select(this.selectedPath);
  }
}
