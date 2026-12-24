import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import ConfirmDialog from './ConfirmDialog.svelte';

function show() {
  const onConfirm = vi.fn();
  const onCancel = vi.fn();

  render(ConfirmDialog, {
    props: {
      topic: 'Sicher?',
      text: 'Wirklich?',
      confirmLabel: 'Ja',
      cancelLabel: 'Nein',
      onConfirm,
      onCancel,
    },
  });

  return { onConfirm, onCancel };
}

describe('ConfirmDialog', () => {
  it('asks its question', () => {
    show();

    const dialog = screen.getByRole('alertdialog', { name: 'Wirklich?' });
    expect(dialog.textContent).toContain('Sicher?');
    expect(dialog.textContent).toContain('Wirklich?');
  });

  it('reports that the user confirms', async () => {
    const { onConfirm, onCancel } = show();

    await fireEvent.click(screen.getByRole('button', { name: 'Ja' }));

    expect(onConfirm).toHaveBeenCalledOnce();
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('reports that the user cancels, by the button or by Escape', async () => {
    const { onConfirm, onCancel } = show();

    await fireEvent.click(screen.getByRole('button', { name: 'Nein' }));
    await fireEvent.keyDown(window, { key: 'Escape' });

    expect(onCancel).toHaveBeenCalledTimes(2);
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
