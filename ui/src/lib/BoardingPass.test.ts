import { render } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import BoardingPass from './BoardingPass.svelte';
import { createExampleBridge } from './bridge';
import { createTranslate } from './i18n';

const t = createTranslate((await createExampleBridge().loadAppShell()).texts);

afterEach(() => vi.useRealTimers());

/** What a row of flaps shows once all have turned. */
function word(container: HTMLElement, row: string): string {
  return [...container.querySelectorAll(`${row} .bottom.lands:not(.waits)`)]
    .map((half) => half.textContent)
    .join('')
    .trim();
}

describe('BoardingPass', () => {
  it('names where the session starts and what is known about it', () => {
    const { container } = render(BoardingPass, {
      props: { t, project: 'tower', branch: 'main', account: 'arbeit', number: 7 },
    });

    expect(container.querySelector('.place')?.textContent?.trim()).toBe('main');
    expect(container.querySelector('.number')?.textContent).toMatch(/ 007$/);
    expect([...container.querySelectorAll('dd')].map((fact) => fact.textContent)).toEqual([
      'tower',
      'arbeit',
    ]);
  });

  it('shows a long branch in full, set small', () => {
    const branch = 'feature/FBDEV-12345-rechnungen_als-pdf-exportieren';
    const { container } = render(BoardingPass, { props: { t, project: 'tower', branch } });

    const place = container.querySelector('.place.long');
    expect(place?.textContent?.trim()).toBe(branch);
  });

  it('starts at the project when there is no branch', () => {
    const { container } = render(BoardingPass, { props: { t, project: 'tower' } });

    expect(container.querySelector('.place')?.textContent?.trim()).toBe('tower');
  });

  it('flaps on to another destination after a while', async () => {
    vi.useFakeTimers();
    const { container } = render(BoardingPass, { props: { t, project: 'tower' } });
    await vi.advanceTimersByTimeAsync(0);
    const first = word(container, '.goal');
    await vi.advanceTimersByTimeAsync(4000);

    expect(first).not.toBe('');
    expect(word(container, '.goal')).not.toBe(first);
  });

  it('keeps every destination short enough for its flaps', () => {
    for (const goal of t('console.fresh.goals').split('|')) {
      expect(goal.length).toBeLessThanOrEqual(10);
    }
  });
});
