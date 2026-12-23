import { fireEvent, render } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import MarkedScrollbar from './MarkedScrollbar.svelte';

/** A view of 1000 px of content, 200 px of it in sight, with two own messages. */
function conversation(): HTMLElement {
  const view = document.createElement('div');
  Object.defineProperties(view, {
    scrollHeight: { value: 1000 },
    clientHeight: { value: 200 },
  });
  for (const [top, height] of [
    [100, 40],
    [600, 1],
  ]) {
    const own = document.createElement('div');
    own.className = 'sent';
    Object.defineProperties(own, { offsetTop: { value: top }, offsetHeight: { value: height } });
    view.append(own);
  }
  document.body.append(view);
  return view;
}

function trackOf(container: HTMLElement): HTMLElement {
  const track = container.querySelector<HTMLElement>('.track')!;
  Object.defineProperty(track, 'clientHeight', { value: 500 });
  return track;
}

describe('MarkedScrollbar', () => {
  it('marks what it is told to instead, by what it stands for', async () => {
    const view = conversation();
    const marksOf = () => [{ top: 500, height: 100, kind: 'change' as const }];
    const { container, rerender } = render(MarkedScrollbar, {
      props: { view: undefined, changes: 0, marksOf },
    });
    trackOf(container);
    await rerender({ view, changes: 1, marksOf });

    const marks = [...container.querySelectorAll<HTMLElement>('.mark')];
    expect(marks.map((mark) => mark.style.cssText)).toEqual(['top: 250px; height: 50px;']);
    expect(marks[0]?.classList.contains('change')).toBe(true);
  });

  it('marks where the own messages stand, at least a few pixels high', async () => {
    const view = conversation();
    const { container, rerender } = render(MarkedScrollbar, {
      props: { view: undefined, changes: 0 },
    });
    trackOf(container);
    await rerender({ view, changes: 1 });

    const marks = [...container.querySelectorAll<HTMLElement>('.mark')];
    expect(marks.map((mark) => [mark.style.top, mark.style.height])).toEqual([
      ['50px', '20px'],
      ['300px', '3px'],
    ]);
  });

  it('is bright while held and lets go again', async () => {
    const view = conversation();
    const { container, rerender } = render(MarkedScrollbar, {
      props: { view: undefined, changes: 0 },
    });
    const track = trackOf(container);
    await rerender({ view, changes: 1 });
    const thumb = container.querySelector<HTMLElement>('.thumb')!;

    await fireEvent.pointerDown(thumb, { button: 0, clientY: 10 });
    expect(track.classList.contains('held')).toBe(true);

    await fireEvent.pointerUp(track);
    expect(track.classList.contains('held')).toBe(false);
  });

  it('pages with a press beside the thumb', async () => {
    const view = conversation();
    const { container, rerender } = render(MarkedScrollbar, {
      props: { view: undefined, changes: 0 },
    });
    const track = trackOf(container);
    await rerender({ view, changes: 1 });

    await fireEvent.pointerDown(track, { button: 0, clientY: 400 });

    expect(view.scrollTop).toBe(180);
  });
});
