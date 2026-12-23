import { describe, expect, it } from 'vitest';
import { createExampleBridge, type RecentSession, type Session } from './bridge';
import { clockText, departures, STATUS_LENGTH, whenLength } from './departures';
import { createTranslate } from './i18n';

const bridge = createExampleBridge();
const t = createTranslate((await bridge.loadAppShell()).texts);
const now = new Date(2026, 11, 23, 14, 5);

const SESSION: Session = {
  id: 'a',
  title: 'Startseite',
  projectPath: '/tower',
  state: 'ready',
  details: {},
} as unknown as Session;

function left(sessionId: string, at: Date | null, lastPrompt: string | null = null): RecentSession {
  return {
    sessionId,
    account: 'main',
    lastActiveSeconds: at === null ? null : at.getTime() / 1000,
    lastPrompt,
  };
}

function board(recent: RecentSession[], sessions: Session[]) {
  return departures({
    recent,
    sessions,
    projects: [{ path: '/tower', name: 'tower', branch: 'main' }],
    now,
    locale: 'de',
    t,
  });
}

describe('departures', () => {
  it('says when a session was left: the time today, yesterday as a word, else the day', () => {
    const when = (at: Date | null) => board([left('a', at)], [SESSION])[0]?.when;

    expect(when(new Date(2026, 11, 23, 0, 1))).toBe('00:01');
    expect(when(new Date(2026, 11, 22, 23, 59))).toBe('GESTERN');
    expect(when(new Date(2026, 11, 21, 23, 59))).toBe('21.12.');
    expect(when(null)).toBe('');
    expect(whenLength('de')).toBeGreaterThanOrEqual('GESTERN'.length);
  });

  it('names project and branch, and what the user wrote last or Claude suggests', () => {
    const recent = [left('a', now, 'mach weiter')];

    expect(board(recent, [SESSION])[0]).toMatchObject({
      title: 'Startseite',
      project: 'tower',
      branch: 'main',
      line: t('start_page.you', { text: 'mach weiter' }),
    });
    expect(board(recent, [{ ...SESSION, suggestion: 'teste es' }])[0]?.line).toBe(
      t('projects.overview.suggestion', { text: 'teste es' }),
    );
  });

  it('leaves out sessions that are gone and shows six at most', () => {
    const sessions = Array.from({ length: 8 }, (_, id) => ({ ...SESSION, id: `${id}` }));

    const flights = board(
      [left('gone', now), ...sessions.map(({ id }) => left(id, now))],
      sessions,
    );

    expect(flights.map(({ id }) => id)).toEqual(['0', '1', '2', '3', '4', '5']);
  });

  it('keeps every status short enough for its flaps', () => {
    for (const name of [
      'needs_you',
      'your_turn',
      'working',
      'background',
      'in_terminal',
      'suggestion',
      'resting',
    ] as const) {
      expect(t(`start_page.status.${name}`).length).toBeLessThanOrEqual(STATUS_LENGTH);
    }
    expect(t('start_page.status.context', { percent: '100' }).length).toBeLessThanOrEqual(
      STATUS_LENGTH,
    );
    expect(t('console.fresh.boarding').length).toBeLessThanOrEqual(STATUS_LENGTH);
  });

  it('shows the clock with two digits each', () => {
    expect(clockText(new Date(2026, 0, 1, 9, 5), 'de')).toBe('09:05');
  });
});
