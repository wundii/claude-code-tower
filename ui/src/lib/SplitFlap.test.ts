import { render } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import SplitFlap from './SplitFlap.svelte';

const halves = (container: HTMLElement) =>
  [...container.querySelectorAll('.half')].map(
    (half) =>
      `${half.className.replace(/\s*svelte-\S+/g, '').replace('half ', '')}:${half.textContent}`,
  );

describe('SplitFlap', () => {
  it('stands still with its letter', () => {
    const { container } = render(SplitFlap, { props: { letter: 'T' } });

    expect(halves(container)).toEqual(['top:T', 'bottom:T']);
  });

  it('lets the old upper half fall and the new lower half land on the old one', async () => {
    const { container, rerender } = render(SplitFlap, { props: { letter: 'T' } });

    await rerender({ letter: 'W' });

    expect(halves(container)).toEqual([
      'top:W',
      'bottom:W',
      'bottom:T',
      'top falls:T',
      'bottom lands:W',
    ]);
  });

  it('turns away from the letter it showed last', async () => {
    const { container, rerender } = render(SplitFlap, { props: { letter: 'T' } });

    await rerender({ letter: 'W' });
    await rerender({ letter: 'R' });

    expect(halves(container)).toEqual([
      'top:R',
      'bottom:R',
      'bottom:W',
      'top falls:W',
      'bottom lands:R',
    ]);
  });

  it('waits for the flaps before it in its row', () => {
    const { container } = render(SplitFlap, { props: { letter: 'T', column: 3 } });

    expect(container.querySelector<HTMLElement>('.flap')?.style.getPropertyValue('--column')).toBe(
      '3',
    );
  });

  it('holds the letter it turns to by itself, until something around it says so', () => {
    const { container } = render(SplitFlap, { props: { letter: 'B', next: 'A' } });

    expect(halves(container)).toEqual([
      'top:A',
      'bottom:B',
      'top falls waits:B',
      'bottom lands waits:A',
    ]);
  });
});
