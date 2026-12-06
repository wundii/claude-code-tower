import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import ToastStack from './ToastStack.svelte';
import { createExampleBridge } from './bridge';
import { createTranslate } from './i18n';
import { ToastsState } from './toasts.svelte';

async function show() {
  const shell = await createExampleBridge().loadAppShell();
  const t = createTranslate(shell.texts);
  const toasts = new ToastsState();

  render(ToastStack, { props: { toasts, t } });

  return { toasts, t };
}

describe('ToastStack', () => {
  it('shows a toast that comes in later', async () => {
    const { toasts } = await show();

    toasts.show('info', 'Hallo');

    expect(await screen.findByText('Hallo')).toBeTruthy();
  });

  it('announces an error at once and other toasts politely', async () => {
    const { toasts } = await show();

    toasts.show('error', 'Fehler');
    toasts.show('info', 'Hinweis');

    expect((await screen.findByRole('alert')).textContent).toContain('Fehler');
    expect((await screen.findByRole('status')).textContent).toContain('Hinweis');
  });

  it('closes a toast by its button', async () => {
    const { toasts, t } = await show();
    toasts.show('error', 'Fehler');

    await fireEvent.click(await screen.findByLabelText(t('toast.dismiss')));

    await waitFor(() => expect(screen.queryByText('Fehler')).toBeNull());
  });

  it('runs the action and closes the toast', async () => {
    const { toasts } = await show();
    const run = vi.fn();
    toasts.show('info', 'Neue Version', { label: 'Ansehen', run });

    await fireEvent.click(await screen.findByText('Ansehen'));

    expect(run).toHaveBeenCalledOnce();
    await waitFor(() => expect(screen.queryByText('Neue Version')).toBeNull());
  });
});
