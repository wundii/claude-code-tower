// Whether there is a newer Tower (spec 0002, U1 to U4). The core asks GitHub once, at the
// start; the footer shows what it found, and a newer version is announced once.

import type { Bridge, UpdateState as Found } from './bridge';
import type { Translate } from './i18n';

type Available = Extract<Found, { kind: 'available' }>;

/**
 * What the toast says about a newer version: that it is there and, where the core knows a
 * way for this system, how it is installed (spec 0002, U2).
 */
export function updateNotice(t: Translate, found: Available): string {
  const there = t('footer.update_toast', { version: found.version });
  const install = found.install ?? null;
  if (install === null) return there;

  return `${there}. ${t(`footer.update_install.${install.kind}`, { file: install.file })}`;
}

export class UpdateState {
  /** What the check found: `null` while it runs, or if it found nothing out. */
  found = $state<Found | null>(null);

  readonly #bridge: Bridge;
  readonly #announce: (found: Available) => void;
  #asked = false;

  /** `announce` is told once about a newer version. */
  constructor(bridge: Bridge, announce: (found: Available) => void = () => {}) {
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
    if (this.found?.kind === 'available') this.#announce(this.found);
  }
}
