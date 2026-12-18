// Where Tower is signed in at GitLab and GitHub (spec 0027, Z1 to Z6), as the settings show it.
// The core decides everything: which instances there are, how to sign in, and what failed.

import type { Bridge, ForgeError, ForgeLogin } from './bridge';

function isForgeError(value: unknown): value is ForgeError {
  return typeof value === 'object' && value !== null && 'kind' in value;
}

export class ForgeLoginsState {
  /** The instances of the projects, with whom Tower is signed in as there. */
  list = $state<ForgeLogin[]>([]);
  /** The instances are being looked for; the first time that asks the hosts. */
  searching = $state(false);
  /** The instance Tower is signing in at or out of right now. */
  busy = $state<string | null>(null);
  /** The instance where Tower cannot sign in by itself and asks for a token. */
  asking = $state<string | null>(null);
  /** Where Jira is, to link tickets; empty if Tower does not know. */
  jira = $state('');
  /** Why the last action at an instance failed. */
  error = $state<{ host: string; error: ForgeError } | null>(null);

  readonly #bridge: Bridge;

  constructor(bridge: Bridge) {
    this.#bridge = bridge;
  }

  /** The settings show the instances: as they are now, without an old failure. */
  async show(): Promise<void> {
    this.error = null;
    this.asking = null;
    this.searching = true;
    this.jira = (await this.#bridge.jiraAddress()) ?? '';
    try {
      this.list = await this.#bridge.listForgeLogins();
    } finally {
      this.searching = false;
    }
  }

  async setJira(address: string): Promise<void> {
    await this.#bridge.setJiraAddress(address);
    this.jira = (await this.#bridge.jiraAddress()) ?? '';
  }

  /** Signs in without the user doing anything; if that cannot be, asks for a token. */
  async signIn(host: string): Promise<void> {
    await this.#act(host, () => this.#bridge.forgeSignIn(host));
  }

  /** Signs in with a pasted token. Says whether Tower is signed in now. */
  async signInWithToken(host: string, token: string): Promise<boolean> {
    return this.#act(host, () => this.#bridge.forgeSignInWithToken(host, token));
  }

  async signOut(host: string): Promise<void> {
    await this.#act(host, () => this.#bridge.forgeSignOut(host));
  }

  async openTokenPage(host: string): Promise<void> {
    try {
      await this.#bridge.openForgeTokenPage(host);
    } catch (error) {
      this.#failed(host, error);
    }
  }

  async #act(host: string, action: () => Promise<ForgeLogin>): Promise<boolean> {
    this.busy = host;
    this.error = null;
    try {
      const login = await action();
      this.list = this.list.map((known) => (known.instance.host === host ? login : known));
      if (this.asking === host) this.asking = null;
      return true;
    } catch (error) {
      this.#failed(host, error);
      return false;
    } finally {
      this.busy = null;
    }
  }

  #failed(host: string, error: unknown): void {
    if (isForgeError(error) && error.kind === 'needsToken') {
      this.asking = host;
      return;
    }
    // The core says why. Anything else is unexpected and counts as "could not be stored".
    this.error = {
      host,
      error: isForgeError(error) ? error : { kind: 'storage', reason: String(error) },
    };
  }
}
