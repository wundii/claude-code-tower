import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import { createExampleBridge } from './bridge';
import { createTranslate } from './i18n';
import QueuedMessages from './QueuedMessages.svelte';

const ROW = 40;

async function show(messages: string[], edited: number | null = null) {
  const t = createTranslate((await createExampleBridge().loadAppShell()).texts);
  const onMove = vi.fn(async () => {});
  const onSave = vi.fn();
  const onLeave = vi.fn();
  const { rerender } = render(QueuedMessages, {
    props: {
      messages,
      t,
      onWithdraw: () => {},
      onMove,
      edited,
      editedText: edited === null ? '' : (messages[edited] ?? ''),
      onEdit: () => {},
      onSave,
      onLeave,
    },
  });
  // Each message is as high as the others, one below the other.
  document.querySelectorAll<HTMLElement>('.message').forEach((row, index) => {
    row.getBoundingClientRect = () => new DOMRect(0, index * ROW, 100, ROW);
  });
  const handles = screen.queryAllByRole('button', { name: t('console.move_queued') });

  return { handles, onLeave, onMove, onSave, rerender, t };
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

  it('take what was written with Enter, but not with Shift+Enter', async () => {
    const { onSave } = await show(['Eins'], 0);
    const field = screen.getByRole('textbox');

    await fireEvent.keyDown(field, { key: 'Enter', shiftKey: true });
    expect(onSave).not.toHaveBeenCalled();
    await fireEvent.keyDown(field, { key: 'Enter' });

    expect(onSave).toHaveBeenCalledOnce();
  });

  it('take no blank text', async () => {
    const { onSave, t } = await show(['Eins'], 0);
    const field = screen.getByRole('textbox');

    await fireEvent.input(field, { target: { value: '  ' } });
    await fireEvent.keyDown(field, { key: 'Enter' });

    expect(onSave).not.toHaveBeenCalled();
    const save = screen.getByRole('button', { name: t('console.save_queued') });
    expect((save as HTMLButtonElement).disabled).toBe(true);
  });

  it('give up editing with Escape', async () => {
    const { onLeave } = await show(['Eins'], 0);

    await fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Escape' });

    expect(onLeave).toHaveBeenCalledOnce();
  });

  it('keep the field and the keyboard when Claude gets one before the edited one', async () => {
    const { rerender } = await show(['Eins', 'Zwei'], 1);
    const field = screen.getByRole('textbox');
    expect(document.activeElement).toBe(field);

    await rerender({ messages: ['Zwei'], edited: 0 });

    expect(screen.getByRole('textbox')).toBe(field);
    expect(document.activeElement).toBe(field);
  });

  it('are edited one at a time', async () => {
    const { t } = await show(['Eins', 'Zwei'], 0);

    expect(screen.queryByRole('button', { name: t('console.edit_queued') })).toBeNull();
  });
});
