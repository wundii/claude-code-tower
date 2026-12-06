import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import { createExampleBridge } from './bridge';
import { createTranslate } from './i18n';
import WindowControls from './WindowControls.svelte';

const shell = await createExampleBridge().loadAppShell();
const t = createTranslate(shell.texts);

function show() {
  const props = { t, onMinimize: vi.fn(), onToggleMaximize: vi.fn(), onClose: vi.fn() };
  render(WindowControls, { props });

  return props;
}

describe('WindowControls', () => {
  it('minimizes the window', async () => {
    const { onMinimize } = show();

    await fireEvent.click(screen.getByLabelText(t('window.minimize')));

    expect(onMinimize).toHaveBeenCalledOnce();
  });

  it('maximizes the window', async () => {
    const { onToggleMaximize } = show();

    await fireEvent.click(screen.getByLabelText(t('window.maximize')));

    expect(onToggleMaximize).toHaveBeenCalledOnce();
  });

  it('closes the window', async () => {
    const { onClose } = show();

    await fireEvent.click(screen.getByLabelText(t('window.close')));

    expect(onClose).toHaveBeenCalledOnce();
  });
});
