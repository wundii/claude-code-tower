// The files of one session as the dialog shows them: the list, which file is selected, how
// it differs from the last commit, and the question before a change is discarded. All of it
// comes from the core; the core also decides what can be discarded.

import type { Bridge, FileDiff, Session, SessionFile } from './bridge';

export class SessionFilesState {
  /** The session whose files are shown, or `null` if the dialog is closed. */
  sessionId = $state<string | null>(null);
  /** The name of the session for the dialog's title. */
  title = $state('');
  /** The folder of the session's project, where the viewer and the editor start. */
  projectPath = $state<string | null>(null);
  list = $state<SessionFile[]>([]);
  /** `false` while the list is on its way. */
  loaded = $state(false);
  /** Claude is working in the session, so nothing can be discarded right now. */
  atWork = $state(false);
  /** Files Git ignores are listed too. They are left out until the user asks for them. */
  showIgnored = $state(false);
  selectedPath = $state<string | null>(null);
  /** How the selected file differs: `undefined` while on its way, `null` if Git cannot say. */
  diff = $state<FileDiff | null | undefined>(undefined);
  /** The file whose change the user is asked to discard, or `null`. */
  asking = $state<SessionFile | null>(null);

  readonly #bridge: Bridge;
  readonly #reportError: () => void;
  /** The state the session had when its files were last read. */
  #seenState: Session['state'] | null = null;

  /** `reportError` is called when a change could not be discarded. */
  constructor(bridge: Bridge, reportError: () => void = () => {}) {
    this.#bridge = bridge;
    this.#reportError = reportError;
  }

  /** The files that are listed: all of them, or all but the ones Git ignores. */
  get shown(): SessionFile[] {
    return this.showIgnored ? this.list : this.list.filter((file) => file.git !== 'ignored');
  }

  /** How many files Git ignores. */
  get ignoredCount(): number {
    return this.list.filter((file) => file.git === 'ignored').length;
  }

  get selected(): SessionFile | null {
    return this.list.find((file) => file.path === this.selectedPath) ?? null;
  }

  /** Shows the files of the session, with the one touched last selected. */
  async open(session: Session, title: string): Promise<void> {
    this.sessionId = session.id;
    this.title = title;
    this.projectPath = session.projectPath;
    this.list = [];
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

  async select(path: string): Promise<void> {
    const sessionId = this.sessionId;
    if (sessionId === null) return;

    this.selectedPath = path;
    this.diff = undefined;

    const diff = await this.#bridge.loadFileDiff(sessionId, path);
    // The user may have closed the dialog or picked another file in the meantime.
    if (this.sessionId !== sessionId || this.selectedPath !== path) return;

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
    this.atWork = files?.atWork ?? false;
    this.loaded = true;

    const kept = this.list.find((file) => file.path === this.selectedPath);
    const shown = kept ?? this.shown.at(0) ?? this.list.at(0);
    if (shown) {
      await this.select(shown.path);
    } else {
      this.selectedPath = null;
    }
  }
}
