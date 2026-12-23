// What the settings hold and where, so that a search finds each of them (spec 0025, S1).

import type { TextKey } from './bridge';
import type { Translate } from './i18n';

export type Rubric =
  | 'display'
  | 'dictation'
  | 'links'
  | 'accounts'
  | 'mergeRequests'
  | 'code'
  | 'plugins'
  | 'hooks'
  | 'sessions';

/** The rubrics with their names; the dialog sorts them by name. */
export const RUBRICS: { rubric: Rubric; title: TextKey }[] = [
  { rubric: 'display', title: 'settings.rubric.display' },
  { rubric: 'dictation', title: 'dictation.setup.title' },
  { rubric: 'links', title: 'settings.rubric.links' },
  { rubric: 'accounts', title: 'accounts.title' },
  { rubric: 'mergeRequests', title: 'settings.rubric.merge_requests' },
  { rubric: 'code', title: 'settings.rubric.code' },
  { rubric: 'plugins', title: 'settings.rubric.plugins' },
  { rubric: 'hooks', title: 'settings.rubric.hooks' },
  { rubric: 'sessions', title: 'settings.rubric.sessions' },
];

export type SettingId =
  | 'textSize'
  | 'bashChanges'
  | 'gitDiff'
  | 'key'
  | 'send'
  | 'language'
  | 'model'
  | 'release'
  | 'device'
  | 'browser'
  | 'profile'
  | 'domains'
  | 'accounts'
  | 'forges'
  | 'languageServers'
  | 'plugins'
  | 'hooks'
  | 'defaultModel';

/** Each setting with the texts it shows, and words a user might look for instead. */
const SETTINGS: { id: SettingId; rubric: Rubric; texts: TextKey[]; words: string }[] = [
  {
    id: 'textSize',
    rubric: 'display',
    texts: ['settings.text_size', 'app.text_size.large', 'app.text_size.larger'],
    words: 'zoom font',
  },
  {
    id: 'bashChanges',
    rubric: 'display',
    texts: ['console.changes.show', 'settings.bash_changes_hint'],
    words: 'diff',
  },
  {
    id: 'gitDiff',
    rubric: 'display',
    texts: ['settings.git_diff', 'git_log.diff.lines', 'git_log.diff.split'],
    words: 'splitscreen split',
  },
  {
    id: 'key',
    rubric: 'dictation',
    texts: ['dictation.setup.key_title'],
    words: 'shortcut hotkey tastenkürzel mikrofon microphone',
  },
  {
    id: 'send',
    rubric: 'dictation',
    texts: ['dictation.setup.send_title', 'dictation.setup.send_hint'],
    words: '',
  },
  {
    id: 'language',
    rubric: 'dictation',
    texts: [
      'dictation.setup.language_title',
      'dictation.setup.language_hint',
      'dictation.setup.language.de',
      'dictation.setup.language.en',
    ],
    words: 'language',
  },
  {
    id: 'model',
    rubric: 'dictation',
    texts: ['dictation.setup.model', 'dictation.setup.model_load'],
    words: 'whisper turbo download',
  },
  {
    id: 'release',
    rubric: 'dictation',
    texts: ['dictation.setup.release_title', 'dictation.setup.release_hint'],
    words: 'ram memory',
  },
  {
    id: 'device',
    rubric: 'dictation',
    texts: ['dictation.setup.device_title', 'dictation.setup.device.graphics'],
    words: 'npu gpu cpu',
  },
  {
    id: 'browser',
    rubric: 'links',
    texts: ['links.browser', 'links.system'],
    words: 'chrome chromium firefox',
  },
  { id: 'profile', rubric: 'links', texts: ['links.profile'], words: 'chrome firefox' },
  {
    id: 'domains',
    rubric: 'links',
    texts: ['links.domains', 'links.domains_hint'],
    words: 'github gitlab',
  },
  {
    id: 'accounts',
    rubric: 'accounts',
    texts: ['accounts.title', 'accounts.hint', 'accounts.name'],
    words: 'login anmeldung ordner folder',
  },
  {
    id: 'forges',
    rubric: 'mergeRequests',
    texts: ['forges.hint', 'forges.sign_in', 'forges.sign_out', 'mr.jira', 'mr.jira_hint'],
    words: 'gitlab github token pull request mr pr login schlüsselbund keyring ssh jira ticket',
  },
  {
    id: 'languageServers',
    rubric: 'code',
    texts: ['code.php.title', 'code.php.hint', 'code.rust.title', 'code.rust.hint'],
    words:
      'phpantom rust-analyzer cargo rustup lsp language server sprachserver syntax highlighting farben definition',
  },
  {
    id: 'plugins',
    rubric: 'plugins',
    texts: ['plugins.title', 'plugins.update_hint'],
    words: 'update marketplace version skills',
  },
  {
    id: 'defaultModel',
    rubric: 'sessions',
    texts: ['settings.default_model', 'settings.default_model_hint'],
    words: 'model standard default fable opus sonnet haiku',
  },
  {
    id: 'hooks',
    rubric: 'hooks',
    texts: ['hooks.hint', 'hooks.tools', 'hooks.name_source', 'hooks.repository'],
    words:
      'hook tool werkzeug version update github quelle source rtk pretooluse posttooluse skript script',
  },
];

/** The settings that hold every word of the query, in a text of theirs or their rubric. */
export function findSettings(query: string, t: Translate): { id: SettingId; rubric: Rubric }[] {
  const wanted = query.toLowerCase().split(/\s+/).filter(Boolean);

  return SETTINGS.filter(({ rubric, texts, words }) => {
    const title = RUBRICS.find((one) => one.rubric === rubric)!.title;
    const all = [title, ...texts].map((key) => t(key));
    const text = `${all.join(' ')} ${words}`.toLowerCase();

    return wanted.every((word) => text.includes(word));
  });
}
