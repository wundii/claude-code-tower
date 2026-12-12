// Whether there is a newer Tower (spec 0002, U1 to U4). The core asks GitHub once, at the
// start; the footer shows what it found.

import type { Bridge, UpdateState as Found } from './bridge';

export class UpdateState {
  /** What the check found: `null` while it runs, or if it found nothing out. */
  found = $state<Found | null>(null);

  readonly #bridge: Bridge;
  #asked = false;

  constructor(bridge: Bridge) {
    this.#bridge = bridge;
  }

  /** Asks, the first time it is called. A check that fails leaves everything as it is. */
  async check(): Promise<void> {
    if (this.#asked) return;
    this.#asked = true;

    try {
      this.found = await this.#bridge.checkForUpdate();
    } catch {
      // Nothing is known then, and nothing is shown (U4).
    }
  }
}
