import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import Splitter from './Splitter.svelte';

function show(width: number) {
  const onResize = vi.fn();
  render(Splitter, { props: { width, min: 200, max: 620, label: 'Breite ändern', onResize } });

  return { onResize, grip: screen.getByLabelText('Breite ändern') };
}

describe('Splitter', () => {
  it('makes the side bar wider and narrower with the arrow keys', async () => {
    const { onResize, grip } = show(320);

    await fireEvent.keyDown(grip, { key: 'ArrowRight' });
    await fireEvent.keyDown(grip, { key: 'ArrowLeft' });

    expect(onResize.mock.calls).toEqual([[336], [304]]);
  });

  it('follows the pointer while it is dragged', async () => {
    const { onResize, grip } = show(320);

    await fireEvent.pointerDown(grip);
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 410 }));

    expect(onResize).toHaveBeenLastCalledWith(410);
  });

  it('stops following once the pointer is let go', async () => {
    const { onResize, grip } = show(320);

    await fireEvent.pointerDown(grip);
    window.dispatchEvent(new MouseEvent('pointerup'));
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 410 }));

    expect(onResize).not.toHaveBeenCalled();
  });

  it('stays between the smallest and the largest width', async () => {
    const { onResize, grip } = show(610);

    await fireEvent.keyDown(grip, { key: 'ArrowRight' });
    await fireEvent.pointerDown(grip);
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 40 }));

    expect(onResize.mock.calls).toEqual([[620], [200]]);
  });

  it('measures the width from where the left part starts', async () => {
    const onResize = vi.fn();
    render(Splitter, {
      props: { width: 320, min: 200, max: 620, label: 'Liste', origin: () => 300, onResize },
    });

    await fireEvent.pointerDown(screen.getByLabelText('Liste'));
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 710 }));

    expect(onResize).toHaveBeenLastCalledWith(410);
  });

  it('changes the height of the upper part of two stacked ones, as a share of the room', async () => {
    const onResize = vi.fn();
    render(Splitter, {
      props: {
        width: 0.5,
        min: 0.2,
        max: 0.8,
        label: 'Höhe',
        stacked: true,
        origin: () => 100,
        unit: () => 400,
        onResize,
      },
    });
    const grip = screen.getByLabelText('Höhe');

    await fireEvent.keyDown(grip, { key: 'ArrowDown' });
    await fireEvent.keyDown(grip, { key: 'ArrowRight' });
    await fireEvent.pointerDown(grip);
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 7, clientY: 200 }));

    expect(onResize.mock.calls).toEqual([[0.54], [0.25]]);
  });

  it('gives the keyboard back after it was dragged', async () => {
    const { grip } = show(320);
    const field = document.body.appendChild(document.createElement('input'));
    field.focus();

    await fireEvent.pointerDown(grip);
    grip.focus();
    window.dispatchEvent(new MouseEvent('pointerup'));

    expect(document.activeElement).toBe(field);
    field.remove();
  });

  it('asks for the usual width on a double click', async () => {
    const onReset = vi.fn();
    render(Splitter, {
      props: { width: 1, min: 0, max: 2, label: 'Linie', onResize: () => {}, onReset },
    });

    await fireEvent.dblClick(screen.getByLabelText('Linie'));

    expect(onReset).toHaveBeenCalledOnce();
  });
});
