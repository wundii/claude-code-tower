import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import CodeBlock from './CodeBlock.svelte';
import { createExampleBridge } from './bridge';
import { createTranslate } from './i18n';

async function show(code: string, language = '') {
  const shell = await createExampleBridge().loadAppShell();
  const t = createTranslate(shell.texts);
  render(CodeBlock, { props: { code, language, foldAt: 2, wrapped: true, t } });

  return { t, code: () => document.querySelector('code')!.textContent };
}

describe('CodeBlock with broken lines', () => {
  it('draws each line by itself and keeps the text', async () => {
    const { code } = await show('eins\nzwei');

    expect(document.querySelectorAll('.line')).toHaveLength(2);
    expect(code()).toBe('eins\nzwei');
  });

  it('keeps the colours', async () => {
    const { code } = await show('echo "eins\nzwei"', 'bash');

    expect(document.querySelectorAll('.line .hljs-string')).toHaveLength(2);
    expect(code()).toBe('echo "eins\nzwei"');
  });

  it('shows the start of a very long line until the user asks for all', async () => {
    const long = 'x'.repeat(9000);
    const { t, code } = await show(long);
    expect(code()!.length).toBeLessThan(long.length);

    await fireEvent.click(screen.getByRole('button', { name: t('console.code.show_all') }));

    expect(code()).toBe(long);
  });
});
