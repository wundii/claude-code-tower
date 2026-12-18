// The "new session" dialog (spec 0001, N1 to N5): which project it is open for, the account
// the session is to run on and the earlier sessions of that project on that account, and the
// name and model a fresh session starts with.

import type { Account, Bridge, Project, ResumableSession } from './bridge';
import { KEEPS_NOTHING, type Kept } from './kept';

/** The models a fresh session can start with, as `--model` takes them. */
export const START_MODELS = ['fable', 'opus', 'sonnet', 'haiku'];
/** The name the chosen model is kept under. */
const KEPT_MODEL = 'new-session-model';

/**
 * What the user picked in the dialog. Without an `account` the session runs on the account of
 * Claude Code's own folder; without a `model` Claude Code's settings decide, without a `name`
 * Claude Code gives the title.
 */
export type NewSessionChoice =
  | { kind: 'fresh'; project: Project; account?: string; model?: string; name?: string }
  | { kind: 'resume'; project: Project; session: ResumableSession; account?: string };

export class NewSessionState {
  /** The project the dialog is open for, or `null` while it is closed. */
  project = $state<Project | null>(null);
  /** The earlier sessions of that project on the picked account, the most recent first. */
  sessions = $state<ResumableSession[]>([]);
  /** The earlier sessions are still being looked up. */
  loading = $state(false);
  /** All accounts. There is a choice only if there is more than one. */
  accounts = $state<Account[]>([]);
  /** The name of the account the user picked, or `undefined` for Claude Code's own. */
  account = $state<string | undefined>(undefined);
  /** The model a fresh session starts with, `''` for Claude Code's settings. Kept for the
   * next time, also over a restart. */
  model = $state('');
  /** The name a fresh session gets, typed before it starts; empty for Claude Code's title. */
  name = $state('');

  readonly #bridge: Bridge;
  readonly #onChoose: (choice: NewSessionChoice) => void;
  readonly #kept: Kept;

  /** `onChoose` is told what the user picked, after the dialog has closed. */
  constructor(
    bridge: Bridge,
    onChoose: (choice: NewSessionChoice) => void,
    kept: Kept = KEEPS_NOTHING,
  ) {
    this.#bridge = bridge;
    this.#onChoose = onChoose;
    this.#kept = kept;
    const model = kept.read(KEPT_MODEL) ?? '';
    if (START_MODELS.includes(model)) this.model = model;
  }

  /** Picks the model a fresh session starts with; `''` leaves it to Claude Code. */
  pickModel(model: string): void {
    this.model = START_MODELS.includes(model) ? model : '';
    this.#kept.write(KEPT_MODEL, this.model);
  }

  /** Opens the dialog at once and fills in the earlier sessions when they are found. */
  async open(project: Project): Promise<void> {
    this.project = project;
    this.account = undefined;
    this.name = '';
    void this.#loadAccounts();

    await this.#loadSessions(project);
  }

  /** Picks the account the session is to run on and shows its earlier sessions. */
  async pickAccount(name: string): Promise<void> {
    const project = this.project;
    if (!project) return;

    this.account = name;
    await this.#loadSessions(project);
  }

  close(): void {
    this.project = null;
    this.sessions = [];
    this.loading = false;
  }

  startFresh(): void {
    const project = this.project;
    if (!project) return;

    const account = this.account;
    const model = this.model === '' ? undefined : this.model;
    const name = this.name.trim() === '' ? undefined : this.name.trim();
    this.close();
    this.#onChoose({ kind: 'fresh', project, account, model, name });
  }

  /** Takes up an earlier session. One that runs outside Tower cannot be taken up. */
  resume(session: ResumableSession): void {
    const project = this.project;
    if (!project || session.runningOutside) return;

    const account = this.account;
    this.close();
    this.#onChoose({ kind: 'resume', project, session, account });
  }

  async #loadAccounts(): Promise<void> {
    try {
      this.accounts = await this.#bridge.listAccounts();
    } catch {
      // Without the accounts there is no choice: the session runs on Claude Code's own.
      this.accounts = [];
    }
  }

  async #loadSessions(project: Project): Promise<void> {
    const account = this.account;
    this.sessions = [];
    this.loading = true;

    let sessions: ResumableSession[] = [];
    try {
      sessions = await this.#bridge.listResumableSessions(project.path, account);
    } catch {
      // Starting fresh must still work if the earlier sessions cannot be found.
    }

    // The user may have closed the dialog, or opened it for another project or picked another
    // account, in the meantime.
    if (this.project?.path !== project.path || this.account !== account) return;

    this.sessions = sessions;
    this.loading = false;
  }
}
