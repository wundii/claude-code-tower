import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';

import SentPastes from './SentPastes.svelte';
import { createTranslate } from './i18n';
import { createExampleBridge } from './bridge';

async function translate() {
  const shell = await createExampleBridge().loadAppShell();
  return createTranslate(shell.texts);
}

describe('SentPastes', () => {
  it('shows a pasted text of a sent message when its placeholder is clicked, and hides it again', async () => {
    const t = await translate();
    const pastes = [
      { number: 1, placeholder: '[Text #1]', text: 'erste Zeile\nzweite Zeile' },
      { number: 2, placeholder: '[Text #2]', text: 'noch ein Text' },
    ];
    const { container } = render(SentPastes, {
      props: { text: 'Sieh dir [Text #2] und [Text #1] an', pastes, t },
    });

    expect(container.textContent).toBe('Sieh dir [Text #2] und [Text #1] an');
    expect(container.querySelector('pre')).toBeNull();

    const first = screen.getByRole('button', { name: '[Text #1]' });
    await fireEvent.click(first);
    expect(container.querySelector('pre')?.textContent).toBe('erste Zeile\nzweite Zeile');
    expect(first.getAttribute('aria-expanded')).toBe('true');

    await fireEvent.click(screen.getByRole('button', { name: '[Text #2]' }));
    expect(container.querySelector('pre')?.textContent).toBe('noch ein Text');

    await fireEvent.click(screen.getByRole('button', { name: '[Text #2]' }));
    expect(container.querySelector('pre')).toBeNull();
  });
});
