import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import { createExampleBridge } from './bridge';
import { createTranslate } from './i18n';
import QueuedMessages from './QueuedMessages.svelte';

const ROW = 40;

async function show(messages: string[]) {
  const t = createTranslate((await createExampleBridge().loadAppShell()).texts);
  const onMove = vi.fn(async () => {});
  const { rerender } = render(QueuedMessages, {
    props: { messages, t, onWithdraw: () => {}, onMove },
  });
  // Each message is as high as the others, one below the other.
  document.querySelectorAll<HTMLElement>('.message').forEach((row, index) => {
    row.getBoundingClientRect = () => new DOMRect(0, index * ROW, 100, ROW);
  });
  const handles = screen.queryAllByRole('button', { name: t('console.move_queued') });

  return { handles, onMove, rerender };
}

describe('the messages that wait', () => {
  it('have nothing to move while there is only one', async () => {
    const { handles } = await show(['Eins']);

    expect(handles).toHaveLength(0);
  });

  it('are put into another order by dragging', async () => {
    const { handles, onMove } = await show(['Eins', 'Zwei', 'Drei']);

    await fireEvent.pointerDown(handles[2]!, { button: 0, clientY: 2 * ROW + 5 });
    await fireEvent.pointerMove(handles[2]!, { clientY: 5 });
    expect(document.querySelector('.message.before')?.textContent).toContain('Eins');
    await fireEvent.pointerUp(handles[2]!);

    expect(onMove).toHaveBeenCalledExactlyOnceWith(2, 'Drei', 0);
  });

  it('stay where they are when one is let go in its own place', async () => {
    const { handles, onMove } = await show(['Eins', 'Zwei']);

    await fireEvent.pointerDown(handles[0]!, { button: 0, clientY: 5 });
    await fireEvent.pointerMove(handles[0]!, { clientY: 30 });
    await fireEvent.pointerUp(handles[0]!);

    expect(onMove).not.toHaveBeenCalled();
  });

  it('stay where they are when the dragging is given up with Escape', async () => {
    const { handles, onMove } = await show(['Eins', 'Zwei']);

    await fireEvent.pointerDown(handles[0]!, { button: 0, clientY: 5 });
    await fireEvent.pointerMove(handles[0]!, { clientY: 79 });
    await fireEvent.keyDown(handles[0]!, { key: 'Escape' });
    await fireEvent.pointerUp(handles[0]!);

    expect(onMove).not.toHaveBeenCalled();
  });

  it('stay where they are when Claude got one during the dragging', async () => {
    const { handles, onMove, rerender } = await show(['Eins', 'Zwei', 'Drei']);

    await fireEvent.pointerDown(handles[0]!, { button: 0, clientY: 5 });
    await fireEvent.pointerMove(handles[0]!, { clientY: 79 });
    await rerender({ messages: ['Zwei', 'Drei'] });
    await fireEvent.pointerUp(handles[0]!);

    expect(onMove).not.toHaveBeenCalled();
  });

  it('can still be dragged when the session changes but its line does not', async () => {
    const { handles, onMove, rerender } = await show(['Eins', 'Zwei']);

    await fireEvent.pointerDown(handles[0]!, { button: 0, clientY: 5 });
    await fireEvent.pointerMove(handles[0]!, { clientY: 79 });
    await rerender({ messages: ['Eins', 'Zwei'] });
    await fireEvent.pointerUp(handles[0]!);

    expect(onMove).toHaveBeenCalledExactlyOnceWith(0, 'Eins', 1);
  });

  it('move with the arrow keys, and the keyboard goes along', async () => {
    const { handles, onMove } = await show(['Eins', 'Zwei']);

    await fireEvent.keyDown(handles[0]!, { key: 'ArrowDown' });

    expect(onMove).toHaveBeenCalledExactlyOnceWith(0, 'Eins', 1);
    await waitFor(() => expect(document.activeElement).toBe(handles[1]));
  });

  it('do not move past the ends of the line', async () => {
    const { handles, onMove } = await show(['Eins', 'Zwei']);

    await fireEvent.keyDown(handles[0]!, { key: 'ArrowUp' });
    await fireEvent.keyDown(handles[1]!, { key: 'ArrowDown' });

    expect(onMove).not.toHaveBeenCalled();
  });
});
