import { render } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createExampleBridge } from './bridge';
import { createTranslate } from './i18n';
import { StartState } from './start.svelte';
import StartBoard from './StartBoard.svelte';

const t = createTranslate((await createExampleBridge().loadAppShell()).texts);

// What stands on the flaps is tested in flapWall.test.ts: here nothing can be drawn.
describe('StartBoard', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('stands until the start is cleared, then the sheets sweep it away', async () => {
    const start = new StartState();
    const { container } = render(StartBoard, { props: { t, start } });
    const board = container.querySelector('.start');

    void start.finish();
    await vi.advanceTimersByTimeAsync(900);
    expect(container.querySelector('canvas')?.classList.contains('shown')).toBe(true);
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
