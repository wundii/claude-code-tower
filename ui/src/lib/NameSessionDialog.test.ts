import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import { createExampleBridge } from './bridge';
import { createTranslate } from './i18n';
import NameSessionDialog from './NameSessionDialog.svelte';

const t = createTranslate((await createExampleBridge().loadAppShell()).texts);

function show() {
  const onName = vi.fn();
  const onSkip = vi.fn();
  render(NameSessionDialog, { props: { t, onName, onSkip } });
  return {
    onName,
    onSkip,
    field: screen.getByRole('textbox', { name: t('sessions.rename.field') }),
  };
}

describe('NameSessionDialog', () => {
  it('keeps the typed name on Enter', async () => {
    const { onName, onSkip, field } = show();
    expect(document.activeElement).toBe(field);

    await fireEvent.input(field, { target: { value: '  Neuer Anlauf ' } });
    await fireEvent.keyDown(field, { key: 'Enter' });

    expect(onName).toHaveBeenCalledWith('Neuer Anlauf');
    expect(onSkip).not.toHaveBeenCalled();
  });

  it('leaves the name to Claude on Escape, on "Später" and for an empty field', async () => {
    const { onName, onSkip, field } = show();

    await fireEvent.keyDown(window, { key: 'Escape' });
    await fireEvent.click(screen.getByRole('button', { name: t('sessions.cleared.skip') }));
    await fireEvent.keyDown(field, { key: 'Enter' });

    expect(onSkip).toHaveBeenCalledTimes(3);
    expect(onName).not.toHaveBeenCalled();
  });
});
