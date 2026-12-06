// How much of each account's limits is used, as the UI shows it. The core knows it from what
// Claude Code says after each turn and when it is asked; the UI only keeps the latest for
// display, and which accounts are being asked for right now.

import type { AccountUsage, Bridge, UsageError } from './bridge';

function isUsageError(value: unknown): value is UsageError {
  return typeof value === 'object' && value !== null && 'kind' in value;
}

export class UsageState {
  /** One entry per account something is known about. */
  accounts = $state<AccountUsage[]>([]);
  /** The accounts whose usage Claude Code is being asked for right now. */
  refreshing = $state<string[]>([]);

  readonly #bridge: Bridge;
  readonly #reportError: (account: string, error: UsageError) => void;

  /** `reportError` hears of an account whose usage could not be asked for. */
  constructor(
    bridge: Bridge,
    reportError: (account: string, error: UsageError) => void = () => {},
  ) {
    this.#bridge = bridge;
    this.#reportError = reportError;

    bridge.onUsageChanged((changed) => this.#take(changed));
  }

  /** Reads the usage from the core. It leaves out limits whose window is over. */
  async load(): Promise<void> {
    this.accounts = await this.#bridge.loadUsage();
  }

  /**
   * Lets the core ask Claude Code for the usage of the account. While the answer is on its
   * way, asking again does nothing.
   */
  async refresh(account: string): Promise<void> {
    if (this.refreshing.includes(account)) return;

    this.refreshing = [...this.refreshing, account];
    try {
      this.#take(await this.#bridge.refreshUsage(account));
    } catch (error) {
      // The core says why. Anything else is unexpected and counts as "could not be asked".
      this.#reportError(
        account,
        isUsageError(error) ? error : { kind: 'notAsked', reason: String(error) },
      );
    } finally {
      this.refreshing = this.refreshing.filter((name) => name !== account);
    }
  }

  /** Asks for the usage of every account Tower knows, for when nothing is known yet. */
  async refreshAll(): Promise<void> {
    const accounts = await this.#bridge.listAccounts();

    await Promise.all(accounts.map((account) => this.refresh(account.name)));
  }

  // The core decides the order of the accounts: a known account keeps its place, a new one
  // goes last until the usage is read again.
  #take(changed: AccountUsage): void {
    const known = this.accounts.some((usage) => usage.account === changed.account);
    this.accounts = known
      ? this.accounts.map((usage) => (usage.account === changed.account ? changed : usage))
      : [...this.accounts, changed];
  }
}
