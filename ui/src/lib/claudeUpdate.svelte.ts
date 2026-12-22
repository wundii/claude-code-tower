// Whether there is a newer Claude Code than the installed one, and its update (spec 0041).
// The core checks once, at the start; the start page reports what it found and how an
// update went.

import type { Bridge, ClaudeUpdateOutcome, ClaudeUpdateState as Found } from './bridge';

export class ClaudeUpdateState {
  /** What the check found; `null` before it ended and if nothing could be found out. */
  found = $state<Found | null>(null);
  /** Claude Code is updating itself. */
  running = $state(false);
  /** How the last update ended; `null` before there was one. */
  outcome = $state<ClaudeUpdateOutcome | null>(null);

  readonly #bridge: Bridge;
  #asked = false;

  constructor(bridge: Bridge) {
    this.#bridge = bridge;
  }

  /** Checks, the first time it is called. A check that fails leaves nothing to report. */
  async check(): Promise<void> {
    if (this.#asked) return;
    this.#asked = true;

    try {
      this.found = await this.#bridge.checkClaudeUpdate();
    } catch {
      // Nothing is known then, and nothing is reported.
    }
  }

  /** Lets Claude Code update itself. One update at a time. */
  async update(): Promise<void> {
    if (this.running) return;

    this.running = true;
    try {
      this.outcome = await this.#bridge.updateClaudeCode();
    } catch {
      this.outcome = { kind: 'failed', detail: null };
    } finally {
      this.running = false;
    }
  }
}
