import { describe, expect, it } from 'vitest';
import { createExampleBridge, EXAMPLE_PLUGINS } from './bridge';
import { createTranslate } from './i18n';
import { boardWords, startNews, type StartFacts } from './startNews';

const t = createTranslate((await createExampleBridge().loadAppShell()).texts);

function facts(some: Partial<StartFacts> = {}): StartFacts {
  return {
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
      word: t('start_page.word.plugins', { count: '1' }),
      title: 'phoenix-framework 3.6.0 → 3.7.0',
      action: { kind: 'copy', command: 'claude plugin update phoenix-framework@fastbill-internal' },
    });
  });

  it('reports a limit from 80 percent on, and the board names the highest', () => {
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
    expect(boardWords(news)).toEqual([
      { word: t('start_page.word.limit', { percent: '91' }), tone: 'tight' },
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
    expect(boardWords(news).map((one) => one.word)).toEqual([
      t('start_page.word.merge_requests', { count: '3' }),
      t('start_page.word.update', { version: '0.19.0' }),
    ]);
  });

  it('keeps every word short enough for the board', () => {
    for (const word of [
      t('start_page.word.plugins', { count: '12' }),
      t('start_page.word.limit', { percent: '100' }),
      t('start_page.word.merge_requests', { count: '12' }),
      t('start_page.word.update', { version: '10.19.10' }),
    ]) {
      expect(word.length).toBeLessThanOrEqual(15);
    }
  });
});
