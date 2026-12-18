// The language servers in the settings (spec 0035, E1 to E5): which are on, which programs are
// on the disk, and loading one, which goes on while the settings are closed.

import type { Bridge, InstallError, LanguageServerKind, LanguageServerState } from './bridge';

export class LanguageServersState {
  list = $state<LanguageServerState[]>([]);
  /** The one whose program is being loaded. */
  loading = $state<LanguageServerKind | null>(null);
  /** How far it is loaded, in percent. At 100 it is checked. */
  percent = $state(0);
  /** Why the last switch did not work, by language server. */
  failed = $state<{ kind: LanguageServerKind; error: InstallError } | null>(null);

  readonly #bridge: Bridge;

  constructor(bridge: Bridge) {
    this.#bridge = bridge;
    bridge.onLanguageServerProgress((percent) => (this.percent = percent));
  }

  async show(): Promise<void> {
    this.list = await this.#bridge.languageServers();
  }

  /** Switches one on, loading its program if needed, or off. */
  async toggle(kind: LanguageServerKind): Promise<void> {
    const server = this.list.find((one) => one.kind === kind);
    if (!server || this.loading !== null) return;
    this.failed = null;
    if (server.enabled) {
      await this.#run(kind, () => this.#bridge.disableLanguageServer(kind));
      return;
    }

    this.loading = kind;
    this.percent = 0;
    try {
      await this.#run(kind, () => this.#bridge.enableLanguageServer(kind));
    } finally {
      this.loading = null;
    }
  }

  async cancel(): Promise<void> {
    await this.#bridge.cancelLanguageServer();
  }

  async remove(kind: LanguageServerKind): Promise<void> {
    this.failed = null;
    await this.#run(kind, () => this.#bridge.removeLanguageServer(kind));
  }

  async #run(kind: LanguageServerKind, change: () => Promise<LanguageServerState[]>) {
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
