import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import InputHistoryPopup from './InputHistoryPopup.svelte';
import { createExampleBridge } from './bridge';
import { createTranslate } from './i18n';
import type { HistoryEntry } from './inputHistory';

const NOW_SECONDS = 1_800_000_000;
const NEWEST = 'Schreib Tests für die Projektliste';
const OLDEST = 'Welche Befehle hat das Makefile?';
/** The earlier inputs, the newest first: sent three minutes ago and at a time not known. */
const HISTORY: HistoryEntry[] = [
  { text: NEWEST, sentSeconds: NOW_SECONDS - 180 },
  { text: OLDEST, sentSeconds: null },
];

async function show(history: HistoryEntry[] = HISTORY) {
  const t = createTranslate((await createExampleBridge().loadAppShell()).texts);
  const onPick = vi.fn();
  const onClose = vi.fn();
  render(InputHistoryPopup, {
    props: { history, t, locale: 'de', nowSeconds: () => NOW_SECONDS, onPick, onClose },
  });

  return { t, onPick, onClose, button: screen.getByLabelText(t('console.history.open')) };
}

async function opened(history: HistoryEntry[] = HISTORY) {
  const shown = await show(history);
  await fireEvent.click(shown.button);

  return { ...shown, search: screen.getByPlaceholderText(shown.t('console.history.search')) };
}

function textOf(option: HTMLElement): string | undefined {
  return option.querySelector('.text')?.textContent;
}

/** The texts of the inputs the list shows, from top to bottom. */
function optionTexts(): (string | undefined)[] {
  return screen.getAllByRole('option').map(textOf);
}

function selectedText(): string | undefined {
  return textOf(screen.getByRole('option', { selected: true }));
}

describe('InputHistoryPopup', () => {
  it('shows the earlier inputs only once it is opened', async () => {
    const { t, button } = await show();
    expect(screen.queryByRole('dialog')).toBeNull();

    await fireEvent.click(button);

    expect(screen.getByRole('dialog', { name: t('console.history.title') })).toBeTruthy();
  });

  it('puts the keyboard into the search field when it opens', async () => {
    const { search } = await opened();

    await waitFor(() => expect(document.activeElement).toBe(search));
  });

  it('lists the earlier inputs with the newest at the bottom', async () => {
    await opened();

    expect(optionTexts()).toEqual([OLDEST, NEWEST]);
  });

  it('has the search field below the inputs', async () => {
    const { search } = await opened();

    const list = screen.getByRole('listbox');

    expect(list.compareDocumentPosition(search)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('starts with the newest input selected', async () => {
    await opened();

    expect(selectedText()).toBe(NEWEST);
  });

  it('tells how long ago an input was sent', async () => {
    await opened();

    expect(screen.getByText('vor 3 Minuten')).toBeTruthy();
  });

  it('tells no time for an input whose time is not known', async () => {
    await opened();

    expect(document.querySelectorAll('time')).toHaveLength(1);
  });

  it('shows only the inputs that fit what is typed', async () => {
    const { search } = await opened();

    await fireEvent.input(search, { target: { value: 'makefile BEFEHLE' } });

    expect(optionTexts()).toEqual(['Welche Befehle hat das Makefile?']);
  });

  it('marks what was typed in the inputs it finds', async () => {
    const { search } = await opened();

    await fireEvent.input(search, { target: { value: 'makefile' } });

    expect(document.querySelector('mark')?.textContent).toBe('Makefile');
  });

  it('says so if no input fits', async () => {
    const { t, search } = await opened();

    await fireEvent.input(search, { target: { value: 'gibt es nicht' } });

    expect(screen.getByText(t('console.history.empty'))).toBeTruthy();
  });

  it('says so if nothing was written to the session yet', async () => {
    const { t } = await opened([]);

    expect(screen.getByText(t('console.history.empty'))).toBeTruthy();
  });

  it('moves the selection to the older input with ArrowUp', async () => {
    const { search } = await opened();

    await fireEvent.keyDown(search, { key: 'ArrowUp' });

    expect(selectedText()).toBe(OLDEST);
  });

  it('moves the selection back to the newer input with ArrowDown', async () => {
    const { search } = await opened();
    await fireEvent.keyDown(search, { key: 'ArrowUp' });

    await fireEvent.keyDown(search, { key: 'ArrowDown' });

    expect(selectedText()).toBe(NEWEST);
  });

  it('keeps the selection on the oldest input at the top of the list', async () => {
    const { search } = await opened();
    await fireEvent.keyDown(search, { key: 'ArrowUp' });

    await fireEvent.keyDown(search, { key: 'ArrowUp' });

    expect(selectedText()).toBe(OLDEST);
  });

  it('keeps the selection on the newest input at the bottom of the list', async () => {
    const { search } = await opened();

    await fireEvent.keyDown(search, { key: 'ArrowDown' });

    expect(selectedText()).toBe(NEWEST);
  });

  it('selects the newest input found again when the search changes', async () => {
    const { search } = await opened();
    await fireEvent.keyDown(search, { key: 'ArrowUp' });

    await fireEvent.input(search, { target: { value: 'e' } });

    expect(selectedText()).toBe(NEWEST);
  });

  it('gives the selected input on Enter', async () => {
    const { onPick, search } = await opened();
    await fireEvent.keyDown(search, { key: 'ArrowUp' });

    await fireEvent.keyDown(search, { key: 'Enter' });

    expect(onPick).toHaveBeenCalledExactlyOnceWith(OLDEST);
  });

  it('gives the input that is clicked', async () => {
    const { onPick } = await opened();

    await fireEvent.click(screen.getByText(OLDEST));

    expect(onPick).toHaveBeenCalledExactlyOnceWith(OLDEST);
  });

  it('closes once an input is chosen', async () => {
    const { search } = await opened();

    await fireEvent.keyDown(search, { key: 'Enter' });

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('gives nothing on Enter if no input fits', async () => {
    const { onPick, search } = await opened();
    await fireEvent.input(search, { target: { value: 'gibt es nicht' } });

    await fireEvent.keyDown(search, { key: 'Enter' });

    expect(onPick).not.toHaveBeenCalled();
  });

  it('closes on Escape', async () => {
    const { search } = await opened();

    await fireEvent.keyDown(search, { key: 'Escape' });

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('gives no input on Escape and says that it closed', async () => {
    const { onPick, onClose, search } = await opened();

    await fireEvent.keyDown(search, { key: 'Escape' });

    expect(onPick).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('opens with an empty search again', async () => {
    const { t, button, search } = await opened();
    await fireEvent.input(search, { target: { value: 'makefile' } });
    await fireEvent.keyDown(search, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    await fireEvent.click(button);

    const field = screen.getByPlaceholderText(t('console.history.search')) as HTMLInputElement;
    expect(field.value).toBe('');
  });
});
