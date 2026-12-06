// The accounts as the UI shows them, and the dialog to add and remove them. The core decides
// everything; after each change the list is read from it again.

import type { Account, AccountError, Bridge } from './bridge';

function isAccountError(value: unknown): value is AccountError {
  return typeof value === 'object' && value !== null && 'kind' in value;
}

export class AccountsState {
  /** All accounts, the one of Claude Code's own folder first. */
  list = $state<Account[]>([]);
  /** The dialog with the accounts is open. */
  shown = $state(false);
  /** Why the last change failed, or `null` if it did not. */
  error = $state<AccountError | null>(null);

  readonly #bridge: Bridge;
  readonly #onChanged: () => void;

  /** `onChanged` is called after an account was added or removed. */
  constructor(bridge: Bridge, onChanged: () => void = () => {}) {
    this.#bridge = bridge;
    this.#onChanged = onChanged;
  }

  /** Reads the accounts from the core. */
  async load(): Promise<void> {
    this.list = await this.#bridge.listAccounts();
  }

  /** Opens the dialog with the accounts as they are now. */
  async show(): Promise<void> {
    this.error = null;
    this.shown = true;
    await this.load();
  }

  close(): void {
    this.shown = false;
    this.error = null;
  }

  /**
   * Lets the user pick the config folder and adds it as an account with this name. Says
   * whether an account was added.
   */
  async addFromDialog(name: string): Promise<boolean> {
    const folder = await this.#bridge.chooseFolder();
    if (folder === null) return false;

    return this.#change(async () => {
      await this.#bridge.addAccount(name, folder);
    });
  }

  async remove(name: string): Promise<void> {
    await this.#change(() => this.#bridge.removeAccount(name));
  }

  async #change(action: () => Promise<void>): Promise<boolean> {
    let done = true;
    try {
      await action();
      this.error = null;
    } catch (error) {
      // The core says why. Anything else is unexpected and counts as "could not be stored".
      this.error = isAccountError(error) ? error : { kind: 'storage', reason: String(error) };
      done = false;
    }

    await this.load();
    if (done) this.#onChanged();
    return done;
  }
}
