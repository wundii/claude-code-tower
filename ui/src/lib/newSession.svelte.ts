// The "new session" dialog (spec 0001, N1 to N5): which project it is open for, the account
// the session is to run on and the earlier sessions of that project on that account, and the
// name and model a fresh session starts with. A model whose weekly limit the account has used
// up cannot be picked: the dialog asks Claude Code for the usage when it opens.

import type { Account, Bridge, Project, ResumableSession } from './bridge';
import { KEEPS_NOTHING, type Kept } from './kept';
import type { UsageState } from './usage.svelte';

/** The models a fresh session can start with, as `--model` takes them. */
export const START_MODELS = ['fable', 'opus', 'sonnet', 'haiku'];
/** The name the model for new sessions is kept under. */
const KEPT_MODEL = 'new-session-model';

/**
 * What the user picked in the dialog. Without an `account` the session runs on the account of
 * Claude Code's own folder; without a `name` Claude Code gives the title.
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
  /** The model every new session starts with, set in the settings (spec 0038, M6); kept
   * over a restart. */
  defaultModel = $state(START_MODELS[0]!);
  /** The model picked for the session the dialog is open for: the default, until the user
   * picks another one there. A fresh session starts with it unless its limit is used up (see
   * `startModel`). */
  model = $state(START_MODELS[0]!);
  /** The name a fresh session gets, typed before it starts; empty for Claude Code's title. */
  name = $state('');

  readonly #bridge: Bridge;
  readonly #onChoose: (choice: NewSessionChoice) => void;
  readonly #kept: Kept;
  readonly #usage: UsageState | null;

  /**
   * `onChoose` is told what the user picked, after the dialog has closed. `usage` knows the
   * limits of the models; without it every model can be picked.
   */
  constructor(
    bridge: Bridge,
    onChoose: (choice: NewSessionChoice) => void,
    kept: Kept = KEEPS_NOTHING,
    usage: UsageState | null = null,
  ) {
    this.#bridge = bridge;
    this.#onChoose = onChoose;
    this.#kept = kept;
    this.#usage = usage;
    const model = kept.read(KEPT_MODEL) ?? '';
    if (START_MODELS.includes(model)) this.defaultModel = model;
    this.model = this.defaultModel;
  }

  /** Picks the model this one fresh session starts with. The next dialog starts with the
   * default again. */
  pickModel(model: string): void {
    if (!START_MODELS.includes(model) || this.blockedUntil(model) !== null) return;
    this.model = model;
  }

  /** Sets the model every new session starts with, and keeps it. */
  setDefaultModel(model: string): void {
    if (!START_MODELS.includes(model)) return;
    this.defaultModel = model;
    this.model = model;
    this.#kept.write(KEPT_MODEL, model);
  }

  /** The name of the account a fresh session runs on. */
  get accountName(): string {
    return this.account ?? this.accounts.find((account) => account.main)?.name ?? 'main';
  }

  /**
   * When the weekly limit of the model starts anew on the picked account, in seconds since
   * 1970, if it is used up; `null` if the model can be used.
   */
  blockedUntil(model: string, nowSeconds = Date.now() / 1000): number | null {
    const usage = this.#usage?.accounts.find((known) => known.account === this.accountName);
    const limit = usage?.models?.find((known) => known.model === model)?.limit;
    if (!limit || limit.usedPercent < 100 || limit.resetsAtSeconds <= nowSeconds) return null;
    return limit.resetsAtSeconds;
  }

  /** The model a fresh session starts with: the picked one, or else the first that is free. */
  get startModel(): string {
    if (this.blockedUntil(this.model) === null) return this.model;
    return START_MODELS.find((model) => this.blockedUntil(model) === null) ?? this.model;
  }

  /** Opens the dialog at once and fills in the earlier sessions when they are found. */
  async open(project: Project): Promise<void> {
    this.project = project;
    this.account = undefined;
    this.name = '';
    this.model = this.defaultModel;
    void this.#loadAccounts().then(() => this.#usage?.refresh(this.accountName));

    await this.#loadSessions(project);
  }

  /** Picks the account the session is to run on and shows its earlier sessions. */
  async pickAccount(name: string): Promise<void> {
    const project = this.project;
    if (!project) return;

    this.account = name;
    void this.#usage?.refresh(name);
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
    const model = this.startModel;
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
