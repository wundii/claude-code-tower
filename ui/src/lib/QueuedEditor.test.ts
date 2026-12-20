import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import { createExampleBridge } from './bridge';
import { ComposerState } from './composer.svelte';
import { createTranslate } from './i18n';
import QueuedEditor from './QueuedEditor.svelte';

async function show(text: string) {
  const bridge = createExampleBridge();
  const shell = await bridge.loadAppShell();
  const t = createTranslate(shell.texts);
  const onSave = vi.fn();
  const onLeave = vi.fn();
  render(QueuedEditor, {
    props: {
      composer: new ComposerState(bridge),
      id: 'edit 1',
      text,
      commands: [
        { name: 'compact', description: '', arguments: [] },
        { name: 'clear', description: '', arguments: [] },
      ] as never,
      onCommands: () => {},
      history: [{ text: 'früher', sentSeconds: null }],
      locale: shell.locale,
      t,
      onSave,
      onLeave,
      onFocus: () => {},
    },
  });
  const field = screen.getByRole<HTMLTextAreaElement>('textbox');

  return { field, onLeave, onSave, t };
}

describe('QueuedEditor', () => {
  it('starts with the keyboard behind the text', async () => {
    const { field } = await show('Eins');

    expect(document.activeElement).toBe(field);
    expect(field.selectionStart).toBe(4);
  });

  it('is done with Enter, but not with Shift+Enter', async () => {
    const { field, onSave } = await show('Eins');

    await fireEvent.keyDown(field, { key: 'Enter', shiftKey: true });
    expect(onSave).not.toHaveBeenCalled();
    await fireEvent.keyDown(field, { key: 'Enter' });

    expect(onSave).toHaveBeenCalledOnce();
  });

  it('takes no blank text', async () => {
    const { field, onSave, t } = await show('Eins');

    await fireEvent.input(field, { target: { value: '  ' } });
    await fireEvent.keyDown(field, { key: 'Enter' });

    expect(onSave).not.toHaveBeenCalled();
    const save = screen.getByRole<HTMLButtonElement>('button', { name: t('console.save_queued') });
    expect(save.disabled).toBe(true);
  });

  it('is given up with Escape', async () => {
    const { field, onLeave } = await show('Eins');

    await fireEvent.keyDown(field, { key: 'Escape' });

    expect(onLeave).toHaveBeenCalledOnce();
  });

  it('offers the commands; Escape closes their list first', async () => {
    const { field, onLeave, onSave } = await show('');
    await fireEvent.input(field, { target: { value: '/c' } });
    expect(screen.getAllByRole('option')).toHaveLength(2);

    await fireEvent.keyDown(field, { key: 'Escape' });
    await waitFor(() => expect(screen.queryAllByRole('option')).toHaveLength(0));
    expect(onLeave).not.toHaveBeenCalled();

    await fireEvent.input(field, { target: { value: '/comp' } });
    await fireEvent.keyDown(field, { key: 'Enter' });
    expect(field.value.trim()).toBe('/compact');
    expect(onSave).not.toHaveBeenCalled();
  });
});
