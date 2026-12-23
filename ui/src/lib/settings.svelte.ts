// The settings dialog (spec 0025): whether it is open, which rubric it shows and what is
// searched for. What can be set is kept by the states of each part.

import type { AccountsState } from './accounts.svelte';
import type { DictationSetupState } from './dictationSetup.svelte';
import type { ForgeLoginsState } from './forgeLogins.svelte';
import type { HookToolsState } from './hookTools.svelte';
import type { LanguageServersState } from './languageServers.svelte';
import type { LinkSetupState } from './linkSetup.svelte';
import type { NewSessionState } from './newSession.svelte';
import type { PluginUpdatesState } from './pluginUpdates.svelte';
import { RUBRICS, type Rubric } from './settingsIndex';

export interface SettingsParts {
  accounts: AccountsState;
  /** Not there where nothing can be recorded. */
  dictation?: DictationSetupState;
  links?: LinkSetupState;
  /** Where Tower is signed in at GitLab and GitHub (spec 0027). */
  forges?: ForgeLoginsState;
  /** The language servers the user can switch on (spec 0035). */
  code?: LanguageServersState;
  /** The plugins of Claude Code and whether they are up to date (spec 0020). */
  plugins?: PluginUpdatesState;
  /** The tools in the hooks of Claude Code (spec 0046). */
  hooks?: HookToolsState;
  /** The dialog "new session", which knows the model new sessions start with (spec 0038). */
  newSession?: NewSessionState;
}

export class SettingsState {
  shown = $state(false);
  /** The rubric stays the one the user looked at last, until Tower is quit. */
  rubric = $state<Rubric>('display');
  query = $state('');

  readonly parts: SettingsParts;

  constructor(parts: SettingsParts) {
    this.parts = parts;
  }

  /** The rubrics that have something to set here. */
  get rubrics(): typeof RUBRICS {
    return RUBRICS.filter(
      ({ rubric }) =>
        (rubric !== 'dictation' || this.parts.dictation !== undefined) &&
        (rubric !== 'links' || this.parts.links !== undefined) &&
        (rubric !== 'mergeRequests' || this.parts.forges !== undefined) &&
        (rubric !== 'code' || this.parts.code !== undefined) &&
        (rubric !== 'plugins' || this.parts.plugins !== undefined) &&
        (rubric !== 'hooks' || this.parts.hooks !== undefined) &&
        (rubric !== 'sessions' || this.parts.newSession !== undefined),
    );
  }

  /** Opens the settings with what holds now, at a rubric or at the last one. */
  open(rubric: Rubric = this.rubric): void {
    this.shown = true;
    void this.parts.accounts.show();
    void this.parts.links?.show();
    void this.parts.forges?.show();
    void this.parts.code?.show();
    void this.parts.hooks?.show();
    void this.parts.dictation?.check();
    this.go(rubric);
  }

  go(rubric: Rubric): void {
    const { dictation } = this.parts;
    this.rubric = rubric;
    this.query = '';
    // Who looks at dictation sees by itself how loading the model ended.
    if (rubric !== 'dictation') dictation?.close();
    else if (dictation && !dictation.shown) void dictation.show();
  }

  close(): void {
    this.shown = false;
    this.query = '';
    this.parts.dictation?.close();
  }
}
