// What Tower can report right after its start, when every session still rests: a newer
// Claude Code, plugins with an update, a limit that runs short, merge requests that wait, a
// newer Tower. The board of
// the start page flaps through the words, the rows below say what can be done.

import type {
  AccountUsage,
  ClaudeUpdateOutcome,
  ClaudeUpdateState,
  Limit,
  Locale,
  MergeRequestBadge,
  PluginCheck,
  UpdateState,
} from './bridge';
import type { BoardTone, BoardWord } from './DepartureBoard.svelte';
import type { Translate } from './i18n';
import { resetsAt } from './usageTime';

/** From here on a limit counts as running short. */
export const HIGH_PERCENT = 80;

export type NewsAction =
  | { kind: 'copy'; command: string }
  | { kind: 'mergeRequests'; path: string }
  | { kind: 'update' }
  /** Lets Claude Code update itself; `retry` after an update that failed. */
  | { kind: 'claudeUpdate'; retry: boolean };

/** What a row means: what the board can say, or something that went well. */
export type NewsTone = BoardTone | 'done';

export interface StartNews {
  id: string;
  tone: NewsTone;
  /** What the board says, shared by all rows of one kind. A row without one is not told there. */
  word?: string;
  title: string;
  detail: string;
  /** The detail is a command. */
  code?: boolean;
  /** What the row reports is under way: its lamp pulses, its button waits. */
  busy?: boolean;
  action?: NewsAction;
}

/** What is known about a newer Claude Code and its update (spec 0041). */
export interface ClaudeFacts {
  found: ClaudeUpdateState | null;
  running: boolean;
  outcome: ClaudeUpdateOutcome | null;
}

export interface StartFacts {
  claude: ClaudeFacts;
  plugins: PluginCheck | null;
  accounts: AccountUsage[];
  /** The projects with what waits in their merge requests, as far as it is known. */
  projects: { path: string; name: string }[];
  badges: Record<string, MergeRequestBadge | null>;
  update: UpdateState | null;
  /** The version of this Tower. */
  own: string;
  locale: Locale;
  t: Translate;
}

export function startNews(facts: StartFacts): StartNews[] {
  const { t } = facts;
  const news: StartNews[] = [];

  const claude = claudeNews(facts.claude, t);
  if (claude !== null) news.push(claude);

  const updates = (facts.plugins?.plugins ?? []).flatMap((plugin) =>
    plugin.state.kind === 'available' ? [{ plugin, state: plugin.state }] : [],
  );
  for (const { plugin, state } of updates) {
    news.push({
      id: `plugin:${plugin.id}`,
      tone: 'action',
      word: t('start_page.word.plugins', { count: `${updates.length}` }),
      title:
        state.version != null
          ? `${plugin.name} ${plugin.version} → ${state.version}`
          : `${plugin.name}: ${t('plugins.available_unnamed')}`,
      detail: state.command,
      code: true,
      action: { kind: 'copy', command: state.command },
    });
  }

  const several = facts.accounts.length > 1;
  const short = facts.accounts.flatMap(({ account, fiveHour, sevenDay }) =>
    [
      { name: t('usage.five_hour'), limit: fiveHour },
      { name: t('usage.seven_day'), limit: sevenDay },
    ].flatMap(({ name, limit }) =>
      limit && limit.usedPercent >= HIGH_PERCENT ? [{ account, name, limit: limit as Limit }] : [],
    ),
  );
  const highest = Math.max(0, ...short.map(({ limit }) => limit.usedPercent));
  for (const { account, name, limit } of short) {
    const used = t('usage.ring', { limit: name, percent: `${limit.usedPercent}` });
    news.push({
      id: `limit:${account}:${name}`,
      tone: 'tight',
      word: t('start_page.word.limit', { percent: `${highest}` }),
      title: several ? `${account} · ${used}` : used,
      detail: t('usage.resets', { when: resetsAt(limit, facts.locale) }),
    });
  }

  const waiting = facts.projects.flatMap(({ path, name }) => {
    const count = facts.badges[path]?.waiting ?? 0;
    return count > 0 ? [{ path, name, count }] : [];
  });
  const all = waiting.reduce((sum, { count }) => sum + count, 0);
  for (const { path, name, count } of waiting) {
    news.push({
      id: `mr:${path}`,
      tone: 'action',
      word: t('start_page.word.merge_requests', { count: `${all}` }),
      title: name,
      detail: `${t('settings.rubric.merge_requests')}: ${t('mr.waiting', { count: `${count}` })}`,
      action: { kind: 'mergeRequests', path },
    });
  }

  if (facts.update?.kind === 'available') {
    const { version } = facts.update;
    news.push({
      id: 'update',
      tone: 'info',
      word: t('start_page.word.update', { version }),
      title: t('footer.update_available', { version }),
      detail: t('footer.update_own', { version: facts.own }),
      action: { kind: 'update' },
    });
  }

  return news;
}

/**
 * The row about a newer Claude Code: that there is one, that it is being installed, or how
 * that ended. `null` if there is none.
 */
function claudeNews({ found, running, outcome }: ClaudeFacts, t: Translate): StartNews | null {
  if (found?.kind !== 'available') return null;

  const { installed, latest } = found;
  const id = 'claude';

  if (running) {
    return {
      id,
      tone: 'info',
      word: t('start_page.word.claude_running'),
      title: t('start_page.claude.running'),
      detail: `${installed} → ${latest}`,
      busy: true,
      action: { kind: 'claudeUpdate', retry: false },
    };
  }
  if (outcome?.kind === 'updated') {
    return {
      id,
      tone: 'done',
      title: t('start_page.claude.done', { version: outcome.version }),
      detail: t('start_page.claude.restart'),
    };
  }
  if (outcome?.kind === 'failed') {
    return {
      id,
      tone: 'tight',
      word: t('start_page.word.claude_failed'),
      title: t('start_page.claude.failed'),
      detail: outcome.detail ?? t('start_page.claude.no_reason'),
      action: { kind: 'claudeUpdate', retry: true },
    };
  }

  return {
    id,
    tone: 'action',
    word: t('start_page.word.claude', { version: latest }),
    title: t('start_page.claude.available', { version: latest }),
    detail: t('footer.update_own', { version: installed }),
    action: { kind: 'claudeUpdate', retry: false },
  };
}

/** What the board flaps through: each word once, in the order of the rows. */
export function boardWords(news: StartNews[]): BoardWord[] {
  const words: BoardWord[] = [];
  for (const { word, tone } of news) {
    if (word === undefined || tone === 'done') continue;
    if (!words.some((one) => one.word === word)) words.push({ word, tone });
  }
  return words;
}
