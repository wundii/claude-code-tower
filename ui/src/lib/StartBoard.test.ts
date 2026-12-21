import { render } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createExampleBridge } from './bridge';
import { createTranslate } from './i18n';
import { StartState } from './start.svelte';
import StartBoard from './StartBoard.svelte';

const t = createTranslate((await createExampleBridge().loadAppShell()).texts);

/** What a row of flaps shows now: the upper halves that stand still. */
function word(flaps: Element | null | undefined): string {
  return [...(flaps?.querySelectorAll('.flap > .top:first-child') ?? [])]
    .map((half) => half.textContent)
    .join('')
    .trim();
}

function rows(container: HTMLElement): string[] {
  return [...container.querySelectorAll('.flaps.name')].map((name) => {
    const state = name.nextElementSibling;
    return `${word(name.previousElementSibling)} ${word(name)} ${word(state)}`.trim();
  });
}

describe('StartBoard', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('comes empty and writes its rows one after the other', async () => {
    const { container } = render(StartBoard, { props: { t, start: new StartState() } });
    expect(rows(container)).toEqual(['', '', '', '', '']);

    await vi.advanceTimersByTimeAsync(60);
    expect(word(container.querySelector('.call'))).toBe(t('console.fresh.boarding'));
    expect(rows(container)[0]).toBe(`TWR 101 ${t('start.projects')} ${t('start.loading')}`);
    expect(rows(container)[1]).toBe('');

    await vi.advanceTimersByTimeAsync(300);
    expect(rows(container)).toEqual([
      `TWR 101 ${t('start.projects')} ${t('start.loading')}`,
      `TWR 102 ${t('start.sessions')} ${t('start.loading')}`,
      `TWR 103 ${t('start.limits')} ${t('start.loading')}`,
      `TWR 104 ${t('start.conflicts')} ${t('start.loading')}`,
      `TWR 105 ${t('start.favorites')} ${t('start.loading')}`,
    ]);
  });

  it('flaps a row over to ready when its part is read', async () => {
    const start = new StartState();
    const { container } = render(StartBoard, { props: { t, start } });
    await vi.advanceTimersByTimeAsync(400);

    start.ready('limits');
    await vi.advanceTimersByTimeAsync(0);

    expect(rows(container)[2]).toBe(`TWR 103 ${t('start.limits')} ${t('start.ready')}`);
    expect(rows(container)[3]).toBe(`TWR 104 ${t('start.conflicts')} ${t('start.loading')}`);
    expect(container.querySelectorAll('.state.done')).toHaveLength(1);
  });

  it('clears the start at its head, then the sheets sweep it away', async () => {
    const start = new StartState();
    const { container } = render(StartBoard, { props: { t, start } });
    const board = container.querySelector('.start');

    void start.finish();
    await vi.advanceTimersByTimeAsync(900);
    expect(word(container.querySelector('.call'))).toBe(t('start.cleared'));
    expect(board?.classList.contains('leaving')).toBe(false);

    await vi.advanceTimersByTimeAsync(700);
    expect(board?.classList.contains('leaving')).toBe(true);
    expect(container.querySelectorAll('.sheets i')).toHaveLength(3);
  });

  it('is decoration for a screen reader', () => {
    const { container } = render(StartBoard, { props: { t, start: new StartState() } });

    expect(container.querySelector('.start')?.getAttribute('aria-hidden')).toBe('true');
  });
});
