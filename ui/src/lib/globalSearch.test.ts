import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createExampleBridge } from './bridge';
import type { Bridge, SearchResult } from './bridge';
import { EXAMPLE_SEARCH_TEXT } from './bridge/example';
import { excerptOf, GlobalSearchState, SEARCH_DELAY, showPicked } from './globalSearch.svelte';
import { SessionsState } from './sessions.svelte';

const NOTHING: SearchResult = { sessions: [], more: false, tooShort: false };

/** A bridge whose search is a stand-in the test answers by hand. */
function withSearch(searchSessions: Bridge['searchSessions']): Bridge {
  return { ...createExampleBridge(), searchSessions };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('GlobalSearchState', () => {
  it('is closed at first, opens and closes', () => {
    const search = new GlobalSearchState(createExampleBridge(), () => {});

    expect(search.shown).toBe(false);
    search.open();
    expect(search.shown).toBe(true);
    search.close();
    expect(search.shown).toBe(false);
  });

  it('asks the core once the user pauses, not per letter', async () => {
    const searchSessions = vi.fn(async () => NOTHING);
    const search = new GlobalSearchState(withSearch(searchSessions), () => {});

    search.type('l');
    search.type('li');
    search.type('lim');
    expect(search.searching).toBe(true);
    expect(searchSessions).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(SEARCH_DELAY);

    expect(searchSessions).toHaveBeenCalledOnce();
    expect(searchSessions).toHaveBeenCalledWith('lim', false);
    expect(search.searching).toBe(false);
    expect(search.result).toEqual(NOTHING);
  });

  it('shows what the core found', async () => {
    const search = new GlobalSearchState(createExampleBridge(), () => {});

    search.type(EXAMPLE_SEARCH_TEXT);
    await vi.advanceTimersByTimeAsync(SEARCH_DELAY);

    expect(search.result?.sessions.map((session) => session.title)).toEqual([
      'Prognose für den Verbrauch',
      'Limits der Accounts anzeigen',
    ]);
    expect(search.failed).toBe(false);
  });

  it('searches again, with the tool calls, when they are asked for', async () => {
    const searchSessions = vi.fn(async () => NOTHING);
    const search = new GlobalSearchState(withSearch(searchSessions), () => {});
    search.type('limit');
    await vi.advanceTimersByTimeAsync(SEARCH_DELAY);

    search.includeTools(true);
    await vi.advanceTimersByTimeAsync(SEARCH_DELAY);

    expect(search.withTools).toBe(true);
    expect(searchSessions).toHaveBeenLastCalledWith('limit', true);
  });

  it('drops a late answer to a text the user has typed over', async () => {
    const answers: ((result: SearchResult) => void)[] = [];
    const searchSessions = vi.fn(
      () => new Promise<SearchResult>((resolve) => answers.push(resolve)),
    );
    const search = new GlobalSearchState(withSearch(searchSessions), () => {});
    const late: SearchResult = { ...NOTHING, more: true };

    search.type('first');
    await vi.advanceTimersByTimeAsync(SEARCH_DELAY);
    search.type('second');
    await vi.advanceTimersByTimeAsync(SEARCH_DELAY);
    answers[1]!(NOTHING);
    await vi.advanceTimersByTimeAsync(0);
    answers[0]!(late);
    await vi.advanceTimersByTimeAsync(0);

    expect(search.result).toEqual(NOTHING);
    expect(search.searching).toBe(false);
  });

  it('says so if the search failed', async () => {
    const search = new GlobalSearchState(
      withSearch(() => Promise.reject(new Error('no core'))),
      () => {},
    );

    search.type('limit');
    await vi.advanceTimersByTimeAsync(SEARCH_DELAY);

    expect(search.failed).toBe(true);
    expect(search.result).toBeNull();
    expect(search.searching).toBe(false);
  });

  it('closes and hands on the picked hit with the text that was searched for', async () => {
    const onPick = vi.fn();
    const search = new GlobalSearchState(createExampleBridge(), onPick);
    search.open();
    search.type(` ${EXAMPLE_SEARCH_TEXT} `);
    await vi.advanceTimersByTimeAsync(SEARCH_DELAY);
    const session = search.result!.sessions[0]!;

    search.pick(session, session.hits[0]!);

    expect(search.shown).toBe(false);
    expect(onPick).toHaveBeenCalledWith({
      session,
      hit: session.hits[0],
      query: EXAMPLE_SEARCH_TEXT,
    });
  });
});

describe('example bridge, search over all sessions', () => {
  it('finds its example text, whatever the case, with the tool calls if asked', async () => {
    vi.useRealTimers();
    const bridge = createExampleBridge();

    const found = await bridge.searchSessions(EXAMPLE_SEARCH_TEXT.toUpperCase(), false);
    const withTools = await bridge.searchSessions(EXAMPLE_SEARCH_TEXT, true);

    const speakers = (result: SearchResult) =>
      result.sessions.flatMap((session) => session.hits.map((hit) => hit.who));
    expect(found.sessions.length).toBeGreaterThan(0);
    expect(speakers(found)).not.toContain('tool');
    expect(speakers(withTools)).toContain('tool');
  });

  it('finds nothing else and says if the text is too short', async () => {
    vi.useRealTimers();
    const bridge = createExampleBridge();

    expect(await bridge.searchSessions('something', false)).toEqual(NOTHING);
    expect(await bridge.searchSessions(' l ', false)).toEqual({ ...NOTHING, tooShort: true });
  });
});

describe('showing a picked hit', () => {
  async function found() {
    vi.useRealTimers();
    const bridge = createExampleBridge();
    const result = await bridge.searchSessions(EXAMPLE_SEARCH_TEXT, false);
    const session = result.sessions.find((candidate) => candidate.hits[0]!.who === 'title')!;

    return { bridge, session };
  }

  it('selects the project, opens the session and the search in it at the hit', async () => {
    const { session } = await found();
    const hit = session.hits[1]!;
    const shows = {
      projects: { select: vi.fn() },
      sessions: { openFound: vi.fn(async () => {}) },
      search: { open: vi.fn() },
    };

    await showPicked({ session, hit, query: 'limit' }, shows);

    expect(shows.projects.select).toHaveBeenCalledWith(session.projectPath);
    expect(shows.sessions.openFound).toHaveBeenCalledWith(session);
    expect(shows.search.open).toHaveBeenCalledWith('limit', excerptOf(hit));
    expect(excerptOf(hit)).toBe(`${hit.before}${hit.found}${hit.after}`);
  });

  it('opens only the session for a hit in its title', async () => {
    const { session } = await found();
    const shows = {
      projects: { select: vi.fn() },
      sessions: { openFound: vi.fn(async () => {}) },
      search: { open: vi.fn() },
    };

    await showPicked({ session, hit: session.hits[0]!, query: 'limit' }, shows);

    expect(shows.sessions.openFound).toHaveBeenCalledOnce();
    expect(shows.search.open).not.toHaveBeenCalled();
  });

  it('takes up an earlier session on the account it was found for and selects it', async () => {
    const { bridge, session } = await found();
    const resumeSession = vi.spyOn(bridge, 'resumeSession');
    const sessions = new SessionsState(bridge);
    await sessions.load();

    await sessions.openFound(session);

    expect(resumeSession).toHaveBeenCalledWith(
      session.projectPath,
      session.sessionId,
      session.title,
      session.account,
    );
    expect(sessions.selectedId).toBe(session.sessionId);
    expect(sessions.selected?.title).toBe(session.title);
  });

  it('only selects a session that is open in Tower already', async () => {
    const { bridge } = await found();
    const resumeSession = vi.spyOn(bridge, 'resumeSession');
    const sessions = new SessionsState(bridge);
    await sessions.load();
    const open = sessions.list[0]!;

    await sessions.openFound({
      projectPath: open.projectPath,
      sessionId: open.id,
      title: 'another title',
      account: 'main',
    });

    expect(resumeSession).not.toHaveBeenCalled();
    expect(sessions.selectedId).toBe(open.id);
  });
});
