import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import Console from './Console.svelte';
import { createExampleBridge } from './bridge';
import { EXAMPLE_AGENTS_REQUEST, EXAMPLE_CHANGES_REQUEST } from './bridge/example';
import { createTranslate } from './i18n';
import { ENTRY_ATTRIBUTE, HIT_ATTRIBUTE } from './searchMarks';
import SearchBarWhenShown from './SearchBarWhenShown.testing.svelte';
import { SessionSearchState } from './sessionSearch.svelte';
import { SessionsState } from './sessions.svelte';
import { TerminalsState } from './terminals.svelte';
import { fakeScreens } from './terminals.testing';

async function show(sessionId: string, search = new SessionSearchState()) {
  const bridge = createExampleBridge();
  const shell = await bridge.loadAppShell();
  const t = createTranslate(shell.texts);
  const sessions = new SessionsState(bridge);
  await sessions.load();
  await sessions.select(sessionId);

  const terminals = new TerminalsState(bridge, fakeScreens().create);
  render(Console, { props: { sessions, terminals, t, locale: shell.locale, search } });
  // The bar stands in the head of the session, outside of the console.
  render(SearchBarWhenShown, { props: { search, t } });

  return { sessions, terminals, search, t };
}

type Shown = Awaited<ReturnType<typeof show>>;

function composer(t: Shown['t']): HTMLTextAreaElement {
  return screen.getByLabelText(t('console.composer.placeholder')) as HTMLTextAreaElement;
}

function field(t: Shown['t']): HTMLInputElement {
  return screen.getByLabelText(t('search.session.field')) as HTMLInputElement;
}

async function openSearch(t: Shown['t']) {
  await fireEvent.keyDown(composer(t), { key: 'f', ctrlKey: true });

  return field(t);
}

async function type(t: Shown['t'], text: string) {
  await fireEvent.input(field(t), { target: { value: text } });
}

function count(t: Shown['t'], current: number, total: number): string {
  return t('search.session.count', { current: `${current}`, total: `${total}` });
}

/** The text of the entry that is marked as the current hit. */
function currentHit(): string | undefined {
  return document.querySelector(`[${HIT_ATTRIBUTE}]`)?.textContent ?? undefined;
}

describe('Console, search in the conversation', () => {
  it('is closed at first and opens with Ctrl+F, with the keyboard in its field', async () => {
    const { t } = await show('beispiel-1');
    expect(screen.queryByRole('search')).toBeNull();

    const searchField = await openSearch(t);

    expect(screen.getByRole('search', { name: t('search.session.open') })).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(searchField));
  });

  it('opens and closes with its button', async () => {
    const { t } = await show('beispiel-1');
    const button = screen.getByRole('button', { name: t('search.session.open') });

    await fireEvent.click(button);
    expect(screen.getByRole('search')).toBeTruthy();
    expect(button.getAttribute('aria-pressed')).toBe('true');

    await fireEvent.click(button);
    expect(screen.queryByRole('search')).toBeNull();
  });

  it('leaves Ctrl+Shift+F to the search over all sessions', async () => {
    const { t } = await show('beispiel-1');

    await fireEvent.keyDown(composer(t), { key: 'F', ctrlKey: true, shiftKey: true });

    expect(screen.queryByRole('search')).toBeNull();
  });

  it('says which hit of how many is shown and marks its entry', async () => {
    const { t } = await show('beispiel-1');
    await openSearch(t);

    await type(t, 'MAKE');

    // The user's message, both tool calls and the answer.
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('4'));
    expect(document.querySelectorAll(`[${HIT_ATTRIBUTE}]`)).toHaveLength(1);
    expect(currentHit()).toBeTruthy();
  });

  it('goes to the next hit with Enter and to the previous with Shift+Enter, around the ends', async () => {
    const { t, search } = await show('beispiel-1');
    await openSearch(t);
    await type(t, 'make');
    await waitFor(() => expect(currentHit()).toBeTruthy());
    search.position = 0;
    await waitFor(() =>
      expect(screen.getByRole('status').textContent?.trim()).toBe(count(t, 1, 4)),
    );
    expect(currentHit()).toContain('Welche Befehle hat das Makefile?');

    await fireEvent.keyDown(field(t), { key: 'Enter' });
    expect(screen.getByRole('status').textContent?.trim()).toBe(count(t, 2, 4));
    await waitFor(() => expect(currentHit()).toContain('Read'));

    await fireEvent.keyDown(field(t), { key: 'Enter', shiftKey: true });
    await fireEvent.keyDown(field(t), { key: 'Enter', shiftKey: true });
    expect(screen.getByRole('status').textContent?.trim()).toBe(count(t, 4, 4));
    await waitFor(() => expect(currentHit()).toContain('Das Makefile hat diese Befehle'));
  });

  it('goes through the hits with its buttons', async () => {
    const { t, search } = await show('beispiel-1');
    await openSearch(t);
    await type(t, 'make');
    await waitFor(() => expect(currentHit()).toBeTruthy());
    search.position = 0;

    await fireEvent.click(screen.getByRole('button', { name: t('search.session.next') }));
    expect(search.position).toBe(1);

    await fireEvent.click(screen.getByRole('button', { name: t('search.session.previous') }));
    expect(search.position).toBe(0);
  });

  it('says so if nothing is found, and marks nothing', async () => {
    const { t } = await show('beispiel-1');
    await openSearch(t);

    await type(t, 'nirgends');

    await waitFor(() =>
      expect(screen.getByRole('status').textContent?.trim()).toBe(t('search.session.none')),
    );
    expect(currentHit()).toBeUndefined();
    expect(
      (screen.getByRole('button', { name: t('search.session.next') }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });

  it('looks only at the own prompts with that lens', async () => {
    const { t } = await show('beispiel-1');
    await openSearch(t);
    await type(t, 'make');

    await fireEvent.click(screen.getByRole('button', { name: t('search.session.lens.prompts') }));

    await waitFor(() =>
      expect(screen.getByRole('status').textContent?.trim()).toBe(count(t, 1, 1)),
    );
    expect(currentHit()).toContain('Welche Befehle hat das Makefile?');
  });

  it("looks only at Claude's questions with that lens", async () => {
    const { t } = await show('beispiel-5');
    await openSearch(t);
    await type(t, 'lint');
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('2'));

    await fireEvent.click(screen.getByRole('button', { name: t('search.session.lens.questions') }));

    await waitFor(() =>
      expect(screen.getByRole('status').textContent?.trim()).toBe(count(t, 1, 1)),
    );
    expect(currentHit()).toContain('Welcher Linter soll es sein?');
  });

  it('closes with Escape, takes the marks away and gives the keyboard back to the composer', async () => {
    const { t } = await show('beispiel-1');
    await openSearch(t);
    await type(t, 'make');
    await waitFor(() => expect(currentHit()).toBeTruthy());

    await fireEvent.keyDown(field(t), { key: 'Escape' });

    expect(screen.queryByRole('search')).toBeNull();
    expect(document.activeElement).toBe(composer(t));
    await waitFor(() => expect(currentHit()).toBeUndefined());
  });

  it('keeps the typed text for the next time', async () => {
    const { t } = await show('beispiel-1');
    await openSearch(t);
    await type(t, 'make');
    await fireEvent.click(screen.getByRole('button', { name: t('dialog.close') }));

    const searchField = await openSearch(t);

    expect(searchField.value).toBe('make');
  });

  it('starts at the hit the search over all sessions asked for', async () => {
    const search = new SessionSearchState();
    // Not the hit it would start at by itself.
    search.open('make', '…Befehle hat das Makefile…');

    const { t } = await show('beispiel-1', search);

    await waitFor(() =>
      expect(screen.getByRole('status').textContent?.trim()).toBe(count(t, 1, 4)),
    );
    expect(field(t).value).toBe('make');
    expect(search.wanted).toBeNull();
  });

  it('does not open while the session is in its terminal', async () => {
    const { t, sessions, terminals } = await show('beispiel-1');
    await terminals.open('beispiel-1');
    await waitFor(() => expect(sessions.selected?.state).toBe('inTerminal'));

    await fireEvent.keyDown(window, { key: 'f', ctrlKey: true });

    expect(screen.queryByLabelText(t('search.session.field'))).toBeNull();
  });

  it('does not open under a dialog', async () => {
    const { t } = await show('beispiel-1');
    const dialog = document.createElement('div');
    dialog.setAttribute('aria-modal', 'true');
    document.body.append(dialog);

    await fireEvent.keyDown(window, { key: 'f', ctrlKey: true });
    dialog.remove();

    expect(screen.queryByLabelText(t('search.session.field'))).toBeNull();
  });

  /** The places of the entries the drawn elements name, in their order. */
  function drawnPlaces(): number[] {
    const conversation = [...document.querySelectorAll('.scroll-room > .conversation')].at(-1)!;

    return [...conversation.children].flatMap((element) =>
      (element.getAttribute(ENTRY_ATTRIBUTE) ?? '').split(' ').filter(Boolean).map(Number),
    );
  }

  it('names the place of every entry at its element, which the marks rely on', async () => {
    for (const sessionId of ['beispiel-1', 'beispiel-3', 'beispiel-4', 'beispiel-5']) {
      const { sessions } = await show(sessionId);

      expect(drawnPlaces()).toEqual(sessions.conversation.map((_, index) => index));
    }
  });

  it('marks the right entry below agents that share a panel, and the panel for each', async () => {
    const { t, sessions } = await show('beispiel-1');
    await sessions.send(EXAMPLE_AGENTS_REQUEST);
    await sessions.send(EXAMPLE_CHANGES_REQUEST);
    await screen.findByText(EXAMPLE_CHANGES_REQUEST);
    expect(drawnPlaces()).toEqual(sessions.conversation.map((_, index) => index));

    await openSearch(t);
    await type(t, EXAMPLE_CHANGES_REQUEST);
    await waitFor(() => expect(currentHit()).toContain(EXAMPLE_CHANGES_REQUEST));

    await type(t, 'Ungenutzte Icons');
    await waitFor(() => expect(currentHit()).toContain('Ungenutzte Icons aufspüren'));
  });

  it('finds what a Bash command changed in a file', async () => {
    const { t, sessions } = await show('beispiel-1');
    await sessions.send(EXAMPLE_CHANGES_REQUEST);
    await screen.findByRole('button', { name: 'compose.yaml' });

    await openSearch(t);
    await type(t, 'image: tower:1.4');

    await waitFor(() => expect(currentHit()).toContain('compose.yaml'));
    expect(document.querySelector(`[${HIT_ATTRIBUTE}] .changes`)).toBeTruthy();
  });
});
