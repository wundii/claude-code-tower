// The language servers in the settings (spec 0035, E1 to E5; spec 0036, R2 and R6): in what
// state each is, and setting one up, which goes on while the settings are closed.

import type { Bridge, InstallError, LanguageServerKind, LanguageServerState } from './bridge';

/** What setting one up is at: which of its programs, the how manieth of how many. */
export interface Setup {
  kind: LanguageServerKind;
  /** The language server itself, or the program it needs, e.g. cargo. */
  part: 'server' | 'program';
  step: number;
  steps: number;
}

/**
 * The one state a language server is in. Only `ready` and `off` can be switched: in all
 * others it could not run.
 */
export type ServerStage =
  'none' | 'missing' | 'settingUp' | 'failed' | 'notRunning' | 'ready' | 'off';

export class LanguageServersState {
  list = $state<LanguageServerState[]>([]);
  /** The one that is being set up. */
  setup = $state<Setup | null>(null);
  /** How far the program is loaded, in percent. At 100 it is checked or installed. */
  percent = $state(0);
  /** Why the last change did not work, by language server. */
  failed = $state<{ kind: LanguageServerKind; error: InstallError } | null>(null);

  readonly #bridge: Bridge;
  #givenUp = false;

  constructor(bridge: Bridge) {
    this.#bridge = bridge;
    bridge.onLanguageServerProgress((percent) => (this.percent = percent));
  }

  async show(): Promise<void> {
    this.list = await this.#bridge.languageServers();
  }

  stageOf(server: LanguageServerState): ServerStage {
    if (this.setup?.kind === server.kind) return 'settingUp';
    if (!server.installed || server.missing != null) {
      if (this.failed?.kind === server.kind) return 'failed';
      return server.installed ? 'missing' : 'none';
    }
    if (!server.enabled) return 'off';
    return server.problem == null ? 'ready' : 'notRunning';
  }

  /** Gets everything one still lacks, its own program and what that needs, and switches it on. */
  async setUp(kind: LanguageServerKind): Promise<void> {
    const server = this.#find(kind);
    if (!server || this.setup) return;
    const loads = !server.installed;
    const steps = (loads ? 1 : 0) + (server.missing == null ? 0 : 1);
    this.failed = null;
    this.#givenUp = false;
    this.percent = 0;
    this.setup = { kind, part: loads ? 'server' : 'program', step: 1, steps };
    try {
      await this.#run(kind, async () => {
        const list = await this.#bridge.enableLanguageServer(kind);
        if (server.missing == null || this.#givenUp) return list;

        this.list = list;
        this.percent = 0;
        this.setup = { kind, part: 'program', step: steps, steps };
        return this.#bridge.installMissingProgram(kind);
      });
    } finally {
      this.setup = null;
    }
  }

  /** Switches one on or off that has everything it needs. */
  async toggle(kind: LanguageServerKind): Promise<void> {
    const server = this.#find(kind);
    if (!server || this.setup || !server.installed || server.missing != null) return;
    await this.#run(kind, () =>
      server.enabled
        ? this.#bridge.disableLanguageServer(kind)
        : this.#bridge.enableLanguageServer(kind),
    );
  }

  /** Forgets that one broke off, so that it starts anew at the next file. */
  async restart(kind: LanguageServerKind): Promise<void> {
    if (this.setup) return;
    await this.#run(kind, async () => {
      await this.#bridge.disableLanguageServer(kind);
      return this.#bridge.enableLanguageServer(kind);
    });
  }

  async cancel(): Promise<void> {
    this.#givenUp = true;
    await this.#bridge.cancelLanguageServer();
  }

  async remove(kind: LanguageServerKind): Promise<void> {
    if (this.setup) return;
    await this.#run(kind, () => this.#bridge.removeLanguageServer(kind));
  }

  #find(kind: LanguageServerKind): LanguageServerState | undefined {
    return this.list.find((one) => one.kind === kind);
  }

  async #run(kind: LanguageServerKind, change: () => Promise<LanguageServerState[]>) {
    this.failed = null;
    try {
      this.list = await change();
    } catch (error) {
      const failure = error as InstallError;
      // Giving it up is no failure to tell about.
      if (failure.kind !== 'cancelled') this.failed = { kind, error: failure };
      this.list = await this.#bridge.languageServers();
    }
  }
}
