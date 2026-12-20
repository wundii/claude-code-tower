import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import { createExampleBridge } from './bridge';
import EmojiField from './EmojiField.svelte';
import { createTranslate } from './i18n';

const shell = await createExampleBridge().loadAppShell();
const t = createTranslate(shell.texts);

function type(field: HTMLTextAreaElement, text: string) {
  field.value = text;
  field.setSelectionRange(text.length, text.length);
  return fireEvent.input(field);
}

describe('EmojiField', () => {
  it('suggests emoji for a short name being typed and takes one with Enter', async () => {
    const onkeydown = vi.fn();
    render(EmojiField, { props: { label: 'Kommentar', onkeydown, t } });
    const field = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Kommentar' });

    await type(field, 'Gut :thu');
    const list = screen.getByRole('listbox', { name: t('emoji.list') });
    expect(within(list).getByText(':thumbsup:')).toBeTruthy();

    await fireEvent.keyDown(field, { key: 'ArrowDown' });
    expect(within(list).getAllByRole('option')[1]?.getAttribute('aria-selected')).toBe('true');
    await fireEvent.keyDown(field, { key: 'Enter' });

    expect(field.value).toBe('Gut 👎');
    await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull());
    expect(onkeydown).not.toHaveBeenCalled();
  });

  it('closes the suggestions with Escape and hands other keys on', async () => {
    const onkeydown = vi.fn();
    render(EmojiField, { props: { label: 'Kommentar', onkeydown, t } });
    const field = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Kommentar' });

    await type(field, ':ta');
    await fireEvent.keyDown(field, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull());
    expect(onkeydown).not.toHaveBeenCalled();

    await fireEvent.keyDown(field, { key: 'Escape' });
    expect(onkeydown).toHaveBeenCalledTimes(1);
  });

  it('puts an emoji from the picker where the caret was', async () => {
    render(EmojiField, { props: { label: 'Kommentar', value: 'Danke!', t } });
    const field = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Kommentar' });
    field.setSelectionRange(5, 5);

    await fireEvent.click(screen.getByRole('button', { name: t('emoji.pick') }));
    const picker = screen.getByRole('dialog', { name: t('emoji.pick') });
    await fireEvent.input(within(picker).getByRole('searchbox'), { target: { value: 'rakete' } });
    await fireEvent.click(within(picker).getByRole('button', { name: ':rocket:' }));

    expect(field.value).toBe('Danke🚀!');
  });
});
