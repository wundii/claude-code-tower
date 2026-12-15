// In which browser and profile links open (spec 0024), for its dialog. The core finds the
// browsers, checks the domains and stores what is set.
import type { Bridge, LinkSettings, LinkSettingsError, LinkSetup, TextKey } from './bridge';

export class LinkSetupState {
  /** The dialog is open. */
  shown = $state(false);
  /** What the core found, or `null` until it answered. */
  setup = $state<LinkSetup | null>(null);
  /** What went wrong last, as the text that says so. */
  problem = $state<TextKey | null>(null);

  readonly #bridge: Bridge;

  constructor(bridge: Bridge) {
    this.#bridge = bridge;
  }

  async show(): Promise<void> {
    this.problem = null;
    this.shown = true;
    await this.#load();
  }

  close(): void {
    this.shown = false;
  }

  /** Leaves links to this browser, or to the desktop with `null`. */
  async chooseBrowser(browser: string | null): Promise<void> {
    await this.#set({ browser, profile: null });
  }

  /** Opens links in this profile, or in the one used last with `null`. */
  async chooseProfile(profile: string | null): Promise<void> {
    await this.#set({ profile });
  }

  /** Gives a domain its own profile. `false` if that was not taken, e.g. as it is no domain. */
  async setDomain(domain: string, profile: string): Promise<boolean> {
    const domains = this.setup?.settings.domains ?? [];
    const known = domains.some((entry) => entry.domain === domain);

    return this.#set({
      domains: known
        ? domains.map((entry) => (entry.domain === domain ? { domain, profile } : entry))
        : [...domains, { domain, profile }],
    });
  }

  async removeDomain(domain: string): Promise<void> {
    const domains = this.setup?.settings.domains ?? [];
    await this.#set({ domains: domains.filter((entry) => entry.domain !== domain) });
  }

  async #set(change: Partial<LinkSettings>): Promise<boolean> {
    if (this.setup === null) return false;

    try {
      await this.#bridge.setLinks({ ...this.setup.settings, ...change });
    } catch (error) {
      const noDomain = (error as LinkSettingsError).kind === 'noDomain';
      this.problem = noDomain ? 'links.error.no_domain' : 'links.error.not_stored';
      return false;
    }
    this.problem = null;
    await this.#load();
    return true;
  }

  async #load(): Promise<void> {
    try {
      this.setup = await this.#bridge.loadLinkSetup();
    } catch {
      this.problem = 'links.error.load';
    }
  }
}
