import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import AnswerCopy from './AnswerCopy.svelte';
import { createExampleBridge } from './bridge';
import { createTranslate } from './i18n';

const shell = await createExampleBridge().loadAppShell();
const t = createTranslate(shell.texts);

describe('AnswerCopy', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('copies the answer as Markdown and says so for a moment', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    render(AnswerCopy, { props: { text: '## Befehle\n\n- `make dev`', t } });
    const button = screen.getByRole('button', { name: t('console.answer.copy') });

    await fireEvent.click(button);

    expect(writeText).toHaveBeenCalledWith('## Befehle\n\n- `make dev`');
    await waitFor(() => expect(button.getAttribute('title')).toBe(t('console.code.copied')));
  });
});
