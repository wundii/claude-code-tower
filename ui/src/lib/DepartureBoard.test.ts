import { render } from '@testing-library/svelte';
import { tick } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createExampleBridge } from './bridge';
import DepartureBoard from './DepartureBoard.svelte';
import { createTranslate } from './i18n';

const t = createTranslate((await createExampleBridge().loadAppShell()).texts);
const goals = t('console.fresh.goals').split('|');

/** The word a row shows now: the upper halves of its flaps. */
function word(container: HTMLElement, row: string): string {
  return [...container.querySelectorAll(`${row} .flap`)]
    .map((flap) => flap.querySelector('.top b')?.textContent)
    .join('')
    .trim();
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('DepartureBoard', () => {
  it('writes its rows once it stands, and is hidden from a screen reader', async () => {
    const { container } = render(DepartureBoard, { props: { t } });
    await tick();

    expect(container.querySelector('.board')?.getAttribute('aria-hidden')).toBe('true');
    expect(word(container, '.board > .flaps:not(.goal)')).toBe(t('console.fresh.number'));
    expect(word(container, '.status')).toBe(t('console.fresh.boarding'));
    expect(container.querySelector('.status')?.classList.contains('calm')).toBe(true);
    expect(container.querySelectorAll('.goal .flap')).toHaveLength(10);
  });

  it('flaps the destination through four different words of the catalog', async () => {
    const { container } = render(DepartureBoard, { props: { t } });
    await tick();

    const shown: string[] = [];
    for (let turn = 0; turn < 4; turn += 1) {
      shown.push(word(container, '.goal'));
      await vi.advanceTimersByTimeAsync(4000);
    }

    expect(new Set(shown).size).toBe(4);
    for (const one of shown) expect(goals).toContain(one);
    expect(word(container, '.goal')).toBe(shown[0]);
  });

  it('picks other destinations with other luck', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const first = render(DepartureBoard, { props: { t } });
    await tick();

    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    const second = render(DepartureBoard, { props: { t } });
    await tick();

    expect(word(first.container, '.goal')).toBe(goals[0]);
    expect(word(second.container, '.goal')).not.toBe(goals[0]);
  });

  it('tells what there is to report, one after the other, in its colour', async () => {
    const { container } = render(DepartureBoard, {
      props: {
        t,
        width: 15,
        news: [
          { word: 'PLUGINS: 1 NEU', tone: 'action' },
          { word: 'LIMIT 86 %', tone: 'tight' },
        ],
      },
    });
    await tick();

    expect(container.querySelectorAll('.status .flap')).toHaveLength(15);
    expect(word(container, '.status')).toBe('PLUGINS: 1 NEU');
    expect(container.querySelector('.status')?.classList.contains('action')).toBe(true);

    await vi.advanceTimersByTimeAsync(3000);
    expect(word(container, '.status')).toBe('LIMIT 86 %');
    expect(container.querySelector('.status')?.classList.contains('tight')).toBe(true);

    await vi.advanceTimersByTimeAsync(3000);
    expect(word(container, '.status')).toBe('PLUGINS: 1 NEU');
  });

  it('keeps every destination short enough for the board', () => {
    for (const goal of goals) expect(goal.length).toBeLessThanOrEqual(10);
  });
});
