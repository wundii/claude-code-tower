import { describe, expect, it } from 'vitest';
import { createExampleBridge } from './bridge';
import {
  DictationKeyState,
  isDown,
  isLetGo,
  refusalOf,
  shortcutOf,
  shortcutText,
  USUAL_SHORTCUT,
} from './dictationKey.svelte';
import { createTranslate } from './i18n';
import type { Kept } from './kept';

function press(code: string, key: string, held: KeyboardEventInit = {}): KeyboardEvent {
  return new KeyboardEvent('keydown', { code, key, ...held });
}

function shortcut(code: string, key: string, held: KeyboardEventInit = {}) {
  return shortcutOf(press(code, key, held))!;
}

function keeps(): Kept {
  const texts = new Map<string, string>();
  return {
    read: (name) => texts.get(name) ?? null,
    write: (name, value) => void texts.set(name, value),
  };
}

describe('the key to dictate with', () => {
  it('is Ctrl+Space unless the user chose another', () => {
    const key = new DictationKeyState();

    expect(key.shortcut).toEqual(USUAL_SHORTCUT);
    expect(key.usual).toBe(true);
  });

  it('is kept for the next start', () => {
    const kept = keeps();
    new DictationKeyState(kept).choose(shortcut('F8', 'F8'));

    const next = new DictationKeyState(kept);

    expect(next.shortcut.code).toBe('F8');
    expect(next.usual).toBe(false);
  });

  it('can be set back', () => {
    const key = new DictationKeyState();
    key.choose(shortcut('F8', 'F8'));

    key.reset();

    expect(key.usual).toBe(true);
  });

  it.each(['kein JSON', '{}', '{"code":"KeyA","label":"A"}'])(
    'is the usual one if what was kept is broken: %s',
    (text) => {
      const key = new DictationKeyState({ read: () => text, write: () => {} });

      expect(key.usual).toBe(true);
    },
  );

  it('stays as it was when the new one is refused', () => {
    const key = new DictationKeyState();

    expect(key.choose(shortcut('KeyD', 'd'))).toBe('plain');

    expect(key.usual).toBe(true);
  });
});

describe('which keys can be chosen', () => {
  it('waits while only modifiers are down', () => {
    expect(shortcutOf(press('ControlLeft', 'Control', { ctrlKey: true }))).toBeNull();
  });

  it.each([
    ['a function key alone', shortcut('F8', 'F8')],
    ['a letter with Ctrl', shortcut('KeyD', 'd', { ctrlKey: true })],
    ['the blank with Alt', shortcut('Space', ' ', { altKey: true })],
    ['a digit with Alt', shortcut('Digit1', '1', { altKey: true })],
  ])('takes %s', (_, chosen) => {
    expect(refusalOf(chosen)).toBeNull();
  });

  it.each([
    ['a letter', shortcut('KeyD', 'd')],
    ['a capital letter', shortcut('KeyD', 'D', { shiftKey: true })],
  ])('refuses %s, which writes', (_, chosen) => {
    expect(refusalOf(chosen)).toBe('plain');
  });

  it.each([
    ['Ctrl+C', shortcut('KeyC', 'c', { ctrlKey: true })],
    ['Ctrl+Shift+F', shortcut('KeyF', 'F', { ctrlKey: true, shiftKey: true })],
    // Where a German keyboard has its Z
    ['Ctrl+Z', shortcut('KeyY', 'z', { ctrlKey: true })],
    ['Ctrl+Enter', shortcut('Enter', 'Enter', { ctrlKey: true })],
    ['Alt+ArrowUp', shortcut('ArrowUp', 'ArrowUp', { altKey: true })],
  ])('refuses %s, which does something else', (_, chosen) => {
    expect(refusalOf(chosen)).toBe('taken');
  });
});

describe('pressing and letting go', () => {
  const chosen = shortcut('KeyD', 'd', { ctrlKey: true, altKey: true });

  it('counts only with exactly its modifiers', () => {
    expect(isDown(chosen, press('KeyD', 'd', { ctrlKey: true, altKey: true }))).toBe(true);
    expect(isDown(chosen, press('KeyD', 'd', { ctrlKey: true }))).toBe(false);
  });

  it('ends with any of its keys, and with no other', () => {
    expect(isLetGo(chosen, press('KeyD', 'd'))).toBe(true);
    expect(isLetGo(chosen, press('AltLeft', 'Alt'))).toBe(true);
    expect(isLetGo(chosen, press('ShiftLeft', 'Shift'))).toBe(false);
  });
});

it('is written as on the keyboard', async () => {
  const t = createTranslate((await createExampleBridge().loadAppShell()).texts);

  expect(shortcutText(t, USUAL_SHORTCUT)).toBe('Strg+Leertaste');
  expect(shortcutText(t, shortcut('Digit7', '/', { ctrlKey: true, shiftKey: true }))).toBe(
    'Strg+Umschalt+7',
  );
  expect(shortcutText(t, shortcut('F8', 'F8'))).toBe('F8');
});
