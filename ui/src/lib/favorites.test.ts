import { describe, expect, it, vi } from 'vitest';
import { createExampleBridge, type Favorite } from './bridge';
import { createTranslate } from './i18n';
import { favoriteErrorText, FavoritesState, firstLine, holds } from './favorites.svelte';

const FAVORITE: Favorite = {
  sessionId: 'fort',
  projectPath: '/work/tower',
  title: null,
  account: 'main',
  text: 'Fertig.',
  keptSeconds: 0,
  pinned: false,
};

function setUp() {
  const bridge = createExampleBridge();
  const shows = {
    projects: { select: vi.fn() },
    sessions: { openFound: vi.fn(async () => {}) },
    views: { show: vi.fn() },
    untitled: 'Neue Session',
  };
  const onError = vi.fn();

  return { bridge, shows, onError, favorites: new FavoritesState(bridge, shows, onError) };
}

describe('the favorites', () => {
  it('keeps an answer and lets go of it again', async () => {
    const { favorites } = setUp();

    await favorites.toggle('beispiel-1', 'Fertig.');
    expect(favorites.has('beispiel-1', 'Fertig.\n')).toBe(true);
    expect(favorites.has('beispiel-2', 'Fertig.')).toBe(false);

    await favorites.toggle('beispiel-1', 'Fertig.');
    expect(favorites.list).toEqual([]);
  });

  it('leaves the list as it was when it cannot be saved', async () => {
    const { favorites, bridge, onError } = setUp();
    bridge.addFavorite = () => Promise.reject({ kind: 'storage' });

    await favorites.toggle('beispiel-1', 'Fertig.');

    expect(favorites.list).toEqual([]);
    expect(onError).toHaveBeenCalledWith({ kind: 'storage' });
  });

  it('takes up the session and wants the answer shown', async () => {
    const { favorites, shows } = setUp();
    favorites.open();

    await favorites.show(FAVORITE);

    expect(shows.projects.select).toHaveBeenCalledWith('/work/tower');
    expect(shows.sessions.openFound).toHaveBeenCalledWith({
      projectPath: '/work/tower',
      sessionId: 'fort',
      title: 'Neue Session',
      account: 'main',
    });
    expect(shows.views.show).toHaveBeenCalledWith('conversation');
    expect(favorites.shown).toBe(false);
    expect(favorites.wanted).toEqual({ sessionId: 'fort', text: 'Fertig.' });
  });

  it('opens nothing and stays open when the conversation is gone', async () => {
    const { favorites, bridge, shows, onError } = setUp();
    const gone = { kind: 'conversationGone' };
    bridge.checkFavorite = () => Promise.reject(gone);
    favorites.open();

    await favorites.show(FAVORITE);

    expect(shows.sessions.openFound).not.toHaveBeenCalled();
    expect(favorites.shown).toBe(true);
    expect(favorites.wanted).toBeNull();
    expect(onError).toHaveBeenCalledWith(gone);
    const t = createTranslate((await bridge.loadAppShell()).texts);
    expect(favoriteErrorText(t, gone)).toBe(t('favorites.error.conversation_gone'));
  });
});

describe('a favorite in the list', () => {
  it.each([
    ['## Merken\n\nText', 'Merken'],
    ['\n- **Erstens** mit `make`', 'Erstens mit make'],
    ['---\n1. Siehe [Doku](https://example.org)', 'Siehe Doku'],
    ['```\nmake dev\n```', 'make dev'],
    ['…', '…'],
  ])('%j is told by %j', (text, expected) => {
    expect(firstLine(text)).toBe(expected);
  });

  it('is found by its text, its session and its project', () => {
    const favorite = { ...FAVORITE, title: 'Makefile' };

    expect(['FERTIG', 'makefile', 'tower', ''].map((query) => holds(favorite, query))).toEqual([
      true,
      true,
      true,
      true,
    ]);
    expect(holds(favorite, 'nichts')).toBe(false);
  });
});
