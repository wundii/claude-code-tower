// Whether there is a newer Tower (spec 0002, U1 to U4). The core asks GitHub once, at the
// start; the footer shows what it found, and a newer version is announced once.

import type { Bridge, UpdateState as Found } from './bridge';

export class UpdateState {
  /** What the check found: `null` while it runs, or if it found nothing out. */
  found = $state<Found | null>(null);

  readonly #bridge: Bridge;
  readonly #announce: (version: string, url: string) => void;
  #asked = false;

  /** `announce` is told once about a newer version and the page of its release. */
  constructor(bridge: Bridge, announce: (version: string, url: string) => void = () => {}) {
    this.#bridge = bridge;
    this.#announce = announce;
  }

  /** Asks, the first time it is called. A check that fails leaves everything as it is. */
  async check(): Promise<void> {
    if (this.#asked) return;
    this.#asked = true;

    try {
      this.found = await this.#bridge.checkForUpdate();
    } catch {
      return;
    }
    if (this.found?.kind === 'available') this.#announce(this.found.version, this.found.url);
  }
}
