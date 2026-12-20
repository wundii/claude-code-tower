import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import { createExampleBridge } from './bridge';
import type { Bridge, SearchResult, SessionHits } from './bridge';
import { EXAMPLE_SEARCH_TEXT } from './bridge/example';
import GlobalSearchDialog from './GlobalSearchDialog.svelte';
import { GlobalSearchState } from './globalSearch.svelte';
import { createTranslate } from './i18n';

const exampleBridge = createExampleBridge();
const shell = await exampleBridge.loadAppShell();
const t = createTranslate(shell.texts);

function show(bridge: Bridge = exampleBridge, canOpen?: (session: SessionHits) => boolean) {
  const onPick = vi.fn();
  // Without a pause, so the tests do not wait.
  const search = new GlobalSearchState(bridge, onPick, 0);
  search.open();
  render(GlobalSearchDialog, { props: { search, locale: shell.locale, t, canOpen } });

  return { search, onPick };
}

function field(): HTMLInputElement {
  return screen.getByLabelText(t('search.all.field')) as HTMLInputElement;
}

async function type(text: string) {
  await fireEvent.input(field(), { target: { value: text } });
}

/** The dialog after the example text was typed and its hits are shown. */
async function showFound(canOpen?: (session: SessionHits) => boolean) {
  const shown = show(exampleBridge, canOpen);
  await type(EXAMPLE_SEARCH_TEXT);
  await screen.findByRole('region', { name: 'Limits der Accounts anzeigen' });

  return shown;
}

describe('GlobalSearchDialog', () => {
  it('starts in the search field and says what to type', () => {
    show();

    expect(screen.getByRole('dialog', { name: t('search.all.title') })).toBeTruthy();
    expect(document.activeElement).toBe(field());
    expect(screen.getByText(t('search.all.hint'))).toBeTruthy();
  });

  it('keeps asking for more if the text is too short', async () => {
    show();

    await type('l');

    await waitFor(() => expect(screen.getByRole('status').textContent).toBe(''));
    expect(screen.getByText(t('search.all.hint'))).toBeTruthy();
  });

  it('says so if nothing was found', async () => {
    show();

    await type('nirgends');

    expect(await screen.findByText(t('search.all.no_match'))).toBeTruthy();
  });

  it('says so if the search failed', async () => {
    show({ ...exampleBridge, searchSessions: () => Promise.reject(new Error('no core')) });

    await type('limit');

    expect(await screen.findByText(t('search.all.error'))).toBeTruthy();
  });

  it('shows the hits a group per session, with project, title and how many there are', async () => {
    await showFound();

    const groups = screen.getAllByRole('region');
    expect(groups.map((group) => group.getAttribute('aria-label'))).toEqual([
      'Prognose für den Verbrauch',
      'Limits der Accounts anzeigen',
    ]);
    expect(within(groups[0]!).getByText('fb-dashboard')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe(
      t('search.all.count', { hits: '7', sessions: '2' }),
    );
  });

  it('says who said it and marks the found text in its excerpt', async () => {
    await showFound();

    const group = screen.getByRole('region', { name: 'Limits der Accounts anzeigen' });
    const hits = within(group).getAllByRole('button');

    expect(hits.map((hit) => hit.querySelector('.who')?.textContent?.trim())).toEqual([
      t('search.all.who.title'),
      t('search.all.who.claude'),
      t('search.all.who.you'),
      t('search.all.who.claude'),
      t('search.all.who.you'),
    ]);
    expect(hits[2]!.querySelector('.excerpt')?.textContent).toBe(
      'und ab 80 % soll das limit rot werden',
    );
    expect(hits[2]!.querySelector('mark')?.textContent).toBe('limit');
    // A message says when it was written, a title does not.
    expect(hits[2]!.querySelector('time')?.textContent?.trim()).not.toBe('');
    expect(hits[0]!.querySelector('time')?.textContent?.trim()).toBe('');
  });

  it('hands on the hit the user clicks and closes', async () => {
    const { search, onPick } = await showFound();
    const group = screen.getByRole('region', { name: 'Limits der Accounts anzeigen' });

    await fireEvent.click(within(group).getAllByRole('button')[2]!);

    const session = search.result!.sessions[1]!;
    expect(onPick).toHaveBeenCalledWith({
      session,
      hit: session.hits[2],
      query: EXAMPLE_SEARCH_TEXT,
    });
    expect(search.shown).toBe(false);
  });

  it('moves through the hits with the arrow keys and picks with Enter', async () => {
    const { search, onPick } = await showFound();

    await fireEvent.keyDown(field(), { key: 'ArrowDown' });
    await fireEvent.keyDown(field(), { key: 'ArrowDown' });
    await fireEvent.keyDown(field(), { key: 'ArrowUp' });
    expect(document.querySelectorAll('.hit.selected')).toHaveLength(1);
    await fireEvent.keyDown(field(), { key: 'Enter' });

    const session = search.result!.sessions[0]!;
    expect(onPick).toHaveBeenCalledWith({
      session,
      hit: session.hits[1],
      query: EXAMPLE_SEARCH_TEXT,
    });
  });

  it('searches the tool calls, too, when asked', async () => {
    await showFound();

    await fireEvent.click(screen.getByRole('button', { name: t('search.all.tools') }));

    expect(await screen.findByText(t('search.all.who.tool'))).toBeTruthy();
    expect(
      screen.getByRole('button', { name: t('search.all.tools') }).getAttribute('aria-pressed'),
    ).toBe('true');
  });

  it('says how many hits of a session are left out and that there are more', async () => {
    const found = await exampleBridge.searchSessions(EXAMPLE_SEARCH_TEXT, false);
    const capped: SearchResult = {
      ...found,
      more: true,
      sessions: found.sessions.map((session) => ({ ...session, hidden: 3 })),
    };
    show({ ...exampleBridge, searchSessions: async () => capped });

    await type('limit');

    expect(await screen.findAllByText(t('search.all.hidden', { count: '3' }))).toHaveLength(2);
    expect(screen.getByText(t('search.all.more', { count: '7' }))).toBeTruthy();
  });

  it('does not offer a session that cannot be opened', async () => {
    const { onPick } = await showFound((session) => session.sessionId !== 'beispiel-limits');
    const group = screen.getByRole('region', { name: 'Limits der Accounts anzeigen' });
    const hit = within(group).getAllByRole('button')[1] as HTMLButtonElement;

    await fireEvent.click(hit);

    expect(hit.disabled).toBe(true);
    expect(within(group).getByText(t('sessions.new.running_outside'))).toBeTruthy();
    expect(onPick).not.toHaveBeenCalled();
  });

  it('closes with Escape, with its button and with a click next to it', async () => {
    const { search } = show();

    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(search.shown).toBe(false);

    search.open();
    await fireEvent.click(screen.getByRole('button', { name: t('dialog.close') }));
    expect(search.shown).toBe(false);

    search.open();
    await fireEvent.click(screen.getByRole('dialog').previousElementSibling!);
    expect(search.shown).toBe(false);
  });
});
