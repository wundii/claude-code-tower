import { describe, expect, it } from 'vitest';
import { createExampleBridge, EXAMPLE_CLAUDE_UPDATE, EXAMPLE_PLUGINS } from './bridge';
import { createTranslate } from './i18n';
import { startNews, type StartFacts } from './startNews';

const t = createTranslate((await createExampleBridge().loadAppShell()).texts);

function facts(some: Partial<StartFacts> = {}): StartFacts {
  return {
    claude: { found: null, running: false, outcome: null },
    plugins: null,
    accounts: [],
    projects: [],
    badges: {},
    update: null,
    own: '0.18.0',
    locale: 'de',
    t,
    ...some,
  };
}

describe('startNews', () => {
  it('has nothing to report when all is well', () => {
    expect(startNews(facts())).toEqual([]);
    expect(
      startNews(
        facts({
          accounts: [{ account: 'main', fiveHour: { usedPercent: 79, resetsAtSeconds: 0 } }],
          claude: { found: { kind: 'current' }, running: false, outcome: null },
          update: { kind: 'current' },
          projects: [{ path: '/a', name: 'a' }],
          badges: { '/a': { kind: 'gitLab', waiting: 0 } },
        }),
      ),
    ).toEqual([]);
  });

  it('reports each plugin with an update and its command', () => {
    const news = startNews(facts({ plugins: EXAMPLE_PLUGINS }));

    expect(news).toHaveLength(1);
    expect(news[0]).toMatchObject({
      tone: 'action',
      title: 'phoenix-framework 3.6.0 → 3.7.0',
      action: { kind: 'copy', command: 'claude plugin update phoenix-framework@fastbill-internal' },
    });
  });

  it('reports a limit from 80 percent on', () => {
    const news = startNews(
      facts({
        accounts: [
          {
            account: 'main',
            fiveHour: { usedPercent: 80, resetsAtSeconds: 1_800_000_000 },
            sevenDay: { usedPercent: 91, resetsAtSeconds: 1_800_000_000 },
          },
        ],
      }),
    );

    expect(news.map((one) => one.title)).toEqual([
      t('usage.ring', { limit: t('usage.five_hour'), percent: '80' }),
      t('usage.ring', { limit: t('usage.seven_day'), percent: '91' }),
    ]);
  });

  it('reports the projects whose merge requests wait, and a newer Tower', () => {
    const news = startNews(
      facts({
        projects: [
          { path: '/a', name: 'a' },
          { path: '/b', name: 'b' },
          { path: '/c', name: 'c' },
        ],
        badges: {
          '/a': { kind: 'gitLab', waiting: 2 },
          '/b': null,
          '/c': { kind: 'gitHub', waiting: 1 },
        },
        update: { kind: 'available', version: '0.19.0', url: '', notes: [], moreNotes: false },
      }),
    );

    expect(news.map((one) => one.action)).toEqual([
      { kind: 'mergeRequests', path: '/a' },
      { kind: 'mergeRequests', path: '/c' },
      { kind: 'update' },
    ]);
  });

  it('reports a newer Claude Code first, with a button that updates it', () => {
    const news = startNews(
      facts({
        claude: { found: EXAMPLE_CLAUDE_UPDATE, running: false, outcome: null },
        plugins: EXAMPLE_PLUGINS,
      }),
    );

    expect(news[0]).toEqual({
      id: 'claude',
      tone: 'action',
      title: t('start_page.claude.available', { version: '2.1.360' }),
      detail: t('footer.update_own', { version: '2.1.354' }),
      action: { kind: 'claudeUpdate', retry: false },
    });
    expect(news).toHaveLength(2);
  });

  it('says that Claude Code is being updated, and the button waits', () => {
    const [row] = startNews(
      facts({ claude: { found: EXAMPLE_CLAUDE_UPDATE, running: true, outcome: null } }),
    );

    expect(row).toMatchObject({
      tone: 'info',
      title: t('start_page.claude.running'),
      detail: '2.1.354 → 2.1.360',
      busy: true,
    });
  });

  it('says that the newer Claude Code is installed, without a button', () => {
    const news = startNews(
      facts({
        claude: {
          found: EXAMPLE_CLAUDE_UPDATE,
          running: false,
          outcome: { kind: 'updated', version: '2.1.361' },
        },
      }),
    );

    expect(news).toEqual([
      {
        id: 'claude',
        tone: 'done',
        title: t('start_page.claude.done', { version: '2.1.361' }),
        detail: t('start_page.claude.restart'),
      },
    ]);
  });

  it('says why an update of Claude Code failed and offers to try again', () => {
    const failed = (detail: string | null) =>
      startNews(
        facts({
          claude: {
            found: EXAMPLE_CLAUDE_UPDATE,
            running: false,
            outcome: { kind: 'failed', detail },
          },
        }),
      )[0];

    expect(failed('No connection')).toMatchObject({
      tone: 'tight',
      title: t('start_page.claude.failed'),
      detail: 'No connection',
      action: { kind: 'claudeUpdate', retry: true },
    });
    expect(failed(null)?.detail).toBe(t('start_page.claude.no_reason'));
  });

  it('says that a retry is running, not that the update failed', () => {
    const [row] = startNews(
      facts({
        claude: {
          found: EXAMPLE_CLAUDE_UPDATE,
          running: true,
          outcome: { kind: 'failed', detail: null },
        },
      }),
    );

    expect(row?.title).toBe(t('start_page.claude.running'));
  });
});
