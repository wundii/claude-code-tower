import { tick } from 'svelte';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import CommandsView from './CommandsView.svelte';
import Console from './Console.svelte';
import { createExampleBridge } from './bridge';
import { EXAMPLE_ANSWER, EXAMPLE_CHANGES_REQUEST, EXAMPLE_PICTURE_REQUEST } from './bridge/example';
import { createTranslate } from './i18n';
import { SessionsState } from './sessions.svelte';
import { TerminalsState } from './terminals.svelte';
import { fakeScreens } from './terminals.testing';

async function show(sessionId: string, more: { bashChanges?: boolean } = {}) {
  const bridge = createExampleBridge();
  const shell = await bridge.loadAppShell();
  const t = createTranslate(shell.texts);
  const sessions = new SessionsState(bridge);
  await sessions.load();
  await sessions.select(sessionId);

  const terminals = new TerminalsState(bridge, fakeScreens().create);
  render(Console, { props: { sessions, terminals, t, locale: shell.locale, ...more } });
  // A tool call in full is shown by the view of the commands, as in the app.
  render(CommandsView, { props: { sessions, t } });

  return { sessions, t };
}

function composer(t: ReturnType<typeof createTranslate>): HTMLTextAreaElement {
  return screen.getByLabelText(t('console.composer.placeholder')) as HTMLTextAreaElement;
}

/** Claude Code suggests the next message of the selected session. */
function suggest(sessions: SessionsState, suggestion: string) {
  sessions.list = sessions.list.map((session) =>
    session.id === sessions.selectedId ? { ...session, suggestion } : session,
  );
}

const FIRST_INPUT = 'Welche Befehle hat das Makefile?';
const SECOND_INPUT = 'Und was macht make check?';

/** Session `beispiel-1` after a second message was sent to it. */
async function showWithTwoInputs() {
  const shown = await show('beispiel-1');
  await shown.sessions.send(SECOND_INPUT);
  await screen.findByText(SECOND_INPUT);

  return shown;
}

async function openHistorySearch(t: ReturnType<typeof createTranslate>) {
  await fireEvent.keyDown(composer(t), { key: 'r', ctrlKey: true });

  return screen.getByPlaceholderText(t('console.history.search')) as HTMLInputElement;
}

/** The texts of the earlier inputs the search shows, from top to bottom. */
function foundInputs(): (string | undefined)[] {
  return screen.getAllByRole('option').map((option) => option.querySelector('.text')?.textContent);
}

describe('Console', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('shows what the user wrote, what Claude answered and the tool calls as lines', async () => {
    const { t } = await show('beispiel-1');
    const talk = within(document.querySelector<HTMLElement>('.console')!);

    expect(talk.getByText('Welche Befehle hat das Makefile?')).toBeTruthy();
    expect(talk.getByText(/Das Makefile hat diese Befehle/)).toBeTruthy();
    // Once as the tool's line, once as code in the answer.
    expect(talk.getAllByText('make help')).toHaveLength(2);
    expect(talk.getAllByText(t('console.tool.failed'))).toHaveLength(1);
  });

  it('shows the pictures Claude read and changed below the lines of the calls', async () => {
    // Nothing comes into sight here; without an observer everything is loaded at once.
    vi.stubGlobal('IntersectionObserver', undefined);
    const { sessions } = await show('beispiel-1');

    await sessions.send(EXAMPLE_PICTURE_REQUEST);

    // Two that were read in a row, and one that was changed, before and after.
    await waitFor(() => expect(document.querySelectorAll('.call .strip img')).toHaveLength(2));
    expect(document.querySelectorAll('.call .card img')).toHaveLength(2);
  });

  it('shows what a Bash command changed below its line', async () => {
    const { sessions } = await show('beispiel-1');

    await sessions.send(EXAMPLE_CHANGES_REQUEST);

    const path = await screen.findByRole('button', { name: 'compose.yaml' });
    expect(path.closest('.call')?.querySelector('.tool .name')?.textContent).toBe('Bash');
  });

  it('leaves out what a Bash command changed when the user does not want it', async () => {
    const { sessions } = await show('beispiel-1', { bashChanges: false });

    await sessions.send(EXAMPLE_CHANGES_REQUEST);

    const talk = within(document.querySelector<HTMLElement>('.console')!);
    expect(await talk.findByText(/rm alt\.sh/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'compose.yaml' })).toBeNull();
  });

  it('marks an answer that is still being written and a tool call that runs', async () => {
    const { t } = await show('beispiel-2');

    const answer = document.querySelector('.assistant.streaming');

    expect(answer?.textContent).toContain('Ich sehe mir zuerst an');
    expect(screen.getAllByText(t('console.tool.running')).length).toBeGreaterThan(0);
  });

  it('shows messages that wait for the end of the turn', async () => {
    const { t } = await show('beispiel-2');

    expect(screen.getByText(/und für den Dialog bitte auch/)).toBeTruthy();
    expect(screen.getByText(t('console.queued'))).toBeTruthy();
  });

  it('shows messages that wait only with the conversation, not while it loads', async () => {
    const { sessions, t } = await show('beispiel-2');
    const { conversation } = sessions;

    sessions.conversation = [];
    sessions.loadingConversation = true;
    await waitFor(() => expect(screen.queryByText(t('console.queued'))).toBeNull());

    sessions.loadingConversation = false;
    sessions.conversation = conversation;
    expect(await screen.findByText(t('console.queued'))).toBeTruthy();
  });

  it('takes back a message that waits for the end of the turn', async () => {
    const { t } = await show('beispiel-2');

    await fireEvent.click(screen.getByRole('button', { name: t('console.withdraw_queued') }));

    expect(screen.queryByText(/und für den Dialog bitte auch/)).toBeNull();
    expect(screen.queryByText(t('console.queued'))).toBeNull();
  });

  it('gives a message that waits another text', async () => {
    const { sessions, t } = await show('beispiel-2');
    await fireEvent.click(screen.getByRole('button', { name: t('console.edit_queued') }));
    const field = await screen.findByRole('textbox', { name: t('console.edit_queued_field') });
    expect((field as HTMLTextAreaElement).value).toBe('und für den Dialog bitte auch');

    await fireEvent.input(field, { target: { value: 'und für das Menü' } });
    await fireEvent.keyDown(field, { key: 'Enter' });

    expect(await screen.findByText(/und für das Menü/)).toBeTruthy();
    expect(sessions.list.find(({ id }) => id === 'beispiel-2')?.queued).toEqual([
      'und für das Menü',
    ]);
  });

  it('keeps what was written into a waiting message while another session is shown', async () => {
    const { sessions, t } = await show('beispiel-2');
    await fireEvent.click(screen.getByRole('button', { name: t('console.edit_queued') }));
    const field = await screen.findByRole('textbox', { name: t('console.edit_queued_field') });
    await fireEvent.input(field, { target: { value: 'halb geschrieben' } });

    await sessions.select('beispiel-1');
    await sessions.select('beispiel-2');

    const again = await screen.findByRole('textbox', { name: t('console.edit_queued_field') });
    expect((again as HTMLTextAreaElement).value).toBe('halb geschrieben');
  });

  it('leaves a waiting message as it was when editing is given up', async () => {
    const { t } = await show('beispiel-2');
    await fireEvent.click(screen.getByRole('button', { name: t('console.edit_queued') }));
    const field = await screen.findByRole('textbox', { name: t('console.edit_queued_field') });
    await fireEvent.input(field, { target: { value: 'etwas anderes' } });

    await fireEvent.keyDown(field, { key: 'Escape' });

    expect(await screen.findByText(/und für den Dialog bitte auch/)).toBeTruthy();
  });

  it('says so if the process of Claude Code ended', async () => {
    const { t } = await show('beispiel-3');

    expect(screen.getByRole('status').textContent).toBe(t('console.notice.process_ended'));
  });

  it('lets the user allow what Claude Code asks for', async () => {
    const { sessions, t } = await show('beispiel-4');

    await fireEvent.click(screen.getByRole('button', { name: t('console.permission.allow') }));

    expect(await screen.findByText(t('console.permission.allowed'))).toBeTruthy();
    expect(sessions.selected?.state).toBe('working');
  });

  it("lets the user answer Claude's questions", async () => {
    const { t } = await show('beispiel-5');

    await fireEvent.click(screen.getByRole('button', { name: /ESLint/ }));
    await fireEvent.click(await screen.findByRole('checkbox', { name: /In der CI/ }));
    await fireEvent.click(screen.getByRole('button', { name: t('console.question.submit') }));

    expect(await screen.findByRole('button', { name: /Ausführung\s+In der CI/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: t('console.question.submit') })).toBeNull();
  });

  it('keeps what was picked while the user reads the conversation or another session', async () => {
    const { sessions, t } = await show('beispiel-5');
    await fireEvent.click(screen.getByRole('button', { name: /ESLint/ }));
    await screen.findByRole('checkbox', { name: /In der CI/ });

    await fireEvent.click(screen.getByRole('button', { name: t('console.question.read') }));
    expect(screen.queryByRole('checkbox', { name: /In der CI/ })).toBeNull();
    await sessions.select('beispiel-1');
    await sessions.select('beispiel-5');
    await fireEvent.click(await screen.findByRole('button', { name: t('console.question.back') }));
    await fireEvent.click(screen.getByRole('button', { name: 'Linter' }));

    const picked = screen.getByRole('button', { name: /ESLint/ });
    expect(picked.getAttribute('aria-pressed')).toBe('true');
  });

  it('brings the questions back if the answer does not reach Claude Code', async () => {
    const { sessions, t } = await show('beispiel-5');
    const answer = vi.spyOn(sessions, 'answerQuestions').mockResolvedValue(false);
    await fireEvent.click(screen.getByRole('button', { name: /ESLint/ }));
    await fireEvent.click(await screen.findByRole('checkbox', { name: /In der CI/ }));

    await fireEvent.click(screen.getByRole('button', { name: t('console.question.submit') }));

    expect(answer).toHaveBeenCalledWith('q1', [['ESLint'], ['In der CI']]);
    const again = await screen.findByRole('checkbox', { name: /In der CI/ });
    expect(again.getAttribute('aria-checked')).toBe('true');
  });

  it('sends the message on Enter and empties the field', async () => {
    const { t } = await show('beispiel-1');
    const field = composer(t);

    await fireEvent.input(field, { target: { value: 'Noch eine Frage' } });
    await fireEvent.keyDown(field, { key: 'Enter' });

    expect(await screen.findByText('Noch eine Frage')).toBeTruthy();
    expect(await screen.findByText(EXAMPLE_ANSWER)).toBeTruthy();
    expect(field.value).toBe('');
  });

  it('offers what Claude Code suggests in the empty field', async () => {
    const { sessions, t } = await show('beispiel-1');

    suggest(sessions, 'Nimm Weg 1');

    await waitFor(() => expect(composer(t).placeholder).toBe('Nimm Weg 1'));
    expect(composer(t).value).toBe('');
  });

  it.each(['Tab', 'ArrowRight'])(
    'takes the suggestion over on %s without sending it',
    async (key) => {
      const { sessions, t } = await show('beispiel-1');
      suggest(sessions, 'Nimm Weg 1');
      await waitFor(() => expect(composer(t).placeholder).toBe('Nimm Weg 1'));

      const notPrevented = await fireEvent.keyDown(composer(t), { key });

      expect(notPrevented).toBe(false);
      expect(composer(t).value).toBe('Nimm Weg 1');
      expect(screen.queryByText('Nimm Weg 1')).toBeNull();
    },
  );

  it('leaves what the user typed instead of the suggestion', async () => {
    const { sessions, t } = await show('beispiel-1');
    suggest(sessions, 'Nimm Weg 1');

    await fireEvent.input(composer(t), { target: { value: 'Lieber Weg 2' } });
    const notPrevented = await fireEvent.keyDown(composer(t), { key: 'ArrowRight' });

    expect(notPrevented).toBe(true);
    expect(composer(t).value).toBe('Lieber Weg 2');
    expect(composer(t).placeholder).toBe(t('console.composer.placeholder'));
  });

  it('leaves Tab alone in a field without a suggestion', async () => {
    const { sessions, t } = await show('beispiel-1');
    sessions.list = sessions.list.map((session) => ({ ...session, suggestion: null }));
    await tick();

    const notPrevented = await fireEvent.keyDown(composer(t), { key: 'Tab' });

    expect(notPrevented).toBe(true);
    expect(composer(t).value).toBe('');
  });

  it('does not send on Shift+Enter', async () => {
    const { sessions, t } = await show('beispiel-1');
    const before = sessions.conversation.length;
    const field = composer(t);

    await fireEvent.input(field, { target: { value: 'Zeile eins' } });
    await fireEvent.keyDown(field, { key: 'Enter', shiftKey: true });

    expect(sessions.conversation).toHaveLength(before);
    expect(field.value).toBe('Zeile eins');
  });

  it('sends by the button, which is off while the field is blank', async () => {
    const { sessions, t } = await show('beispiel-1');
    const before = sessions.conversation.length;
    const button = screen.getByRole('button', { name: t('console.composer.send') });
    expect((button as HTMLButtonElement).disabled).toBe(true);

    await fireEvent.input(composer(t), { target: { value: 'Per Knopf' } });
    await fireEvent.click(button);

    await waitFor(() => expect(sessions.conversation).toHaveLength(before + 2));
  });

  it('shows a tool call in full, with all of its input and its output', async () => {
    const { t } = await show('beispiel-1');

    await fireEvent.click(screen.getAllByTitle(t('console.tool.open', { name: 'Bash' }))[0]!);

    expect(await screen.findByText('Listet die Befehle des Makefiles auf')).toBeTruthy();
    expect(screen.getByText(/Kommando nicht gefunden/)).toBeTruthy();
    expect(
      screen.getByText(t('console.tool.position', { position: '2', count: '2' })),
    ).toBeTruthy();
  });

  it('steps from a tool call to the one before and leaves it with Escape', async () => {
    const { sessions, t } = await show('beispiel-1');
    await fireEvent.click(screen.getAllByTitle(t('console.tool.open', { name: 'Bash' }))[0]!);

    await fireEvent.click(screen.getByLabelText(t('console.tool.previous')));

    expect(
      await screen.findByText(t('console.tool.position', { position: '1', count: '2' })),
    ).toBeTruthy();
    expect((screen.getByLabelText(t('console.tool.previous')) as HTMLButtonElement).disabled).toBe(
      true,
    );

    await fireEvent.keyDown(window, { key: 'Escape' });

    expect(sessions.toolCallId).toBeNull();
  });

  it('says so if nothing is known about a tool call any more', async () => {
    const { t } = await show('beispiel-2');

    await fireEvent.click(screen.getByTitle(t('console.tool.open', { name: 'Grep' })));

    expect(await screen.findByText(t('console.tool.unknown'))).toBeTruthy();
  });

  it('keeps what was written to a session while another one is looked at', async () => {
    const { sessions, t } = await show('beispiel-1');
    await fireEvent.input(composer(t), { target: { value: 'noch nicht fertig' } });

    await sessions.select('beispiel-2');
    await waitFor(() => expect(composer(t).value).toBe(''));
    await sessions.select('beispiel-1');

    await waitFor(() => expect(composer(t).value).toBe('noch nicht fertig'));
  });

  it('brings back the last input on ArrowUp in the empty field', async () => {
    const { t } = await show('beispiel-1');
    const field = composer(t);

    await fireEvent.keyDown(field, { key: 'ArrowUp' });

    expect(field.value).toBe(FIRST_INPUT);
  });

  it('goes to the input before with every further ArrowUp', async () => {
    const { t } = await showWithTwoInputs();
    const field = composer(t);
    await fireEvent.keyDown(field, { key: 'ArrowUp' });

    await fireEvent.keyDown(field, { key: 'ArrowUp' });

    expect(field.value).toBe(FIRST_INPUT);
  });

  it('goes back to the newer input on ArrowDown', async () => {
    const { t } = await showWithTwoInputs();
    const field = composer(t);
    await fireEvent.keyDown(field, { key: 'ArrowUp' });
    await fireEvent.keyDown(field, { key: 'ArrowUp' });

    await fireEvent.keyDown(field, { key: 'ArrowDown' });

    expect(field.value).toBe(SECOND_INPUT);
  });

  it('leaves the text alone on ArrowUp below the first line', async () => {
    const { t } = await show('beispiel-1');
    const field = composer(t);
    await fireEvent.input(field, { target: { value: 'eins\nzwei\ndrei' } });
    field.setSelectionRange(7, 7);

    await fireEvent.keyDown(field, { key: 'ArrowUp' });

    expect(field.value).toBe('eins\nzwei\ndrei');
  });

  it('lets the caret move as usual on ArrowUp below the first line', async () => {
    const { t } = await show('beispiel-1');
    const field = composer(t);
    await fireEvent.input(field, { target: { value: 'eins\nzwei\ndrei' } });
    field.setSelectionRange(7, 7);

    const leftToTheField = await fireEvent.keyDown(field, { key: 'ArrowUp' });

    expect(leftToTheField).toBe(true);
  });

  it('leaves the text alone on ArrowUp with a modifier key', async () => {
    const { t } = await show('beispiel-1');
    const field = composer(t);

    await fireEvent.keyDown(field, { key: 'ArrowUp', shiftKey: true });

    expect(field.value).toBe('');
  });

  it('leaves the text alone on ArrowDown while the user writes', async () => {
    const { t } = await show('beispiel-1');
    const field = composer(t);
    await fireEvent.input(field, { target: { value: 'halb getippt' } });

    await fireEvent.keyDown(field, { key: 'ArrowDown' });

    expect(field.value).toBe('halb getippt');
  });

  it('brings back the typed text on ArrowDown past the newest input', async () => {
    const { t } = await show('beispiel-1');
    const field = composer(t);
    await fireEvent.input(field, { target: { value: 'halb getippt' } });
    await fireEvent.keyDown(field, { key: 'ArrowUp' });

    await fireEvent.keyDown(field, { key: 'ArrowDown' });

    expect(field.value).toBe('halb getippt');
  });

  it('keeps an input the user edits as the text of the field', async () => {
    const { t } = await show('beispiel-1');
    const field = composer(t);
    await fireEvent.keyDown(field, { key: 'ArrowUp' });
    await fireEvent.input(field, { target: { value: 'Welche Befehle hat die CI?' } });

    await fireEvent.keyDown(field, { key: 'ArrowDown' });

    expect(field.value).toBe('Welche Befehle hat die CI?');
  });

  it('brings back the earlier inputs of the selected session', async () => {
    const { sessions, t } = await show('beispiel-1');
    await sessions.select('beispiel-3');
    const field = composer(t);

    await fireEvent.keyDown(field, { key: 'ArrowUp' });

    expect(field.value).toBe('Räum die Abhängigkeiten auf');
  });

  it('brings back a message that still waits for the end of the turn first', async () => {
    const { t } = await show('beispiel-2');
    const field = composer(t);

    await fireEvent.keyDown(field, { key: 'ArrowUp' });

    expect(field.value).toBe('und für den Dialog bitte auch');
  });

  it('does not go on in another session with a walk through the inputs', async () => {
    const { sessions, t } = await show('beispiel-1');
    await fireEvent.keyDown(composer(t), { key: 'ArrowUp' });
    await sessions.select('beispiel-3');
    await waitFor(() => expect(composer(t).value).toBe(''));

    await fireEvent.keyDown(composer(t), { key: 'ArrowDown' });

    expect(composer(t).value).toBe('');
  });

  it('opens the search in the earlier inputs on Ctrl+R, with the keyboard in it', async () => {
    const { t } = await show('beispiel-1');

    const search = await openHistorySearch(t);

    await waitFor(() => expect(document.activeElement).toBe(search));
  });

  it('opens the search in the earlier inputs by its button', async () => {
    const { t } = await show('beispiel-1');

    await fireEvent.click(screen.getByRole('button', { name: t('console.history.open') }));

    expect(screen.getByRole('dialog', { name: t('console.history.title') })).toBeTruthy();
  });

  it('shows only the earlier inputs that fit what is typed into the search', async () => {
    const { t } = await showWithTwoInputs();
    const search = await openHistorySearch(t);

    await fireEvent.input(search, { target: { value: 'makefile' } });

    expect(foundInputs()).toEqual([FIRST_INPUT]);
  });

  it('takes the input selected in the search into the field on Enter', async () => {
    const { t } = await showWithTwoInputs();
    const field = composer(t);
    await fireEvent.input(field, { target: { value: 'halb getippt' } });
    const search = await openHistorySearch(t);
    await fireEvent.keyDown(search, { key: 'ArrowUp' });

    await fireEvent.keyDown(search, { key: 'Enter' });

    expect(field.value).toBe(FIRST_INPUT);
  });

  it('closes the search on Escape and leaves the text of the field', async () => {
    const { t } = await show('beispiel-1');
    const field = composer(t);
    await fireEvent.input(field, { target: { value: 'halb getippt' } });
    const search = await openHistorySearch(t);

    await fireEvent.keyDown(search, { key: 'Escape' });

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(field.value).toBe('halb getippt');
  });

  it('gives the keyboard back to the field when the search closes', async () => {
    const { t } = await show('beispiel-1');
    const search = await openHistorySearch(t);
    await waitFor(() => expect(document.activeElement).toBe(search));

    await fireEvent.keyDown(search, { key: 'Escape' });

    expect(document.activeElement).toBe(composer(t));
  });

  it('shows the earlier inputs of the selected session in the search', async () => {
    const { sessions, t } = await show('beispiel-1');
    await sessions.select('beispiel-3');

    await openHistorySearch(t);

    expect(foundInputs()).toEqual(['Räum die Abhängigkeiten auf']);
  });

  it('runs a command with a menu of its own in the real terminal', async () => {
    const { sessions, t } = await show('beispiel-1');
    await sessions.loadCommands();

    await fireEvent.input(composer(t), { target: { value: '/mcp' } });
    await fireEvent.keyDown(composer(t), { key: 'Enter' });

    await waitFor(() => expect(screen.getByText(t('terminal.title'))).toBeTruthy());
    expect(sessions.selected?.state).toBe('inTerminal');
  });

  it('runs a command of Tower itself and sends it to no session', async () => {
    const { sessions, t } = await show('beispiel-1');
    await sessions.loadCommands();
    const run = vi.spyOn(sessions, 'runTowerCommand');
    const sent = vi.spyOn(sessions, 'send');

    await fireEvent.input(composer(t), { target: { value: '/claude:account' } });
    await fireEvent.keyDown(composer(t), { key: 'Enter' });

    await waitFor(() => expect(run).toHaveBeenCalledTimes(1));
    expect(run.mock.calls[0]![0].name).toBe('claude:account');
    expect(sent).not.toHaveBeenCalled();
    expect(composer(t).value).toBe('');
  });

  it('shows the file a tool call names', async () => {
    const bridge = createExampleBridge();
    const shell = await bridge.loadAppShell();
    const t = createTranslate(shell.texts);
    const sessions = new SessionsState(bridge);
    await sessions.load();
    await sessions.select('beispiel-1');
    const opened: string[] = [];
    render(Console, {
      props: {
        sessions,
        terminals: new TerminalsState(bridge, fakeScreens().create),
        t,
        locale: shell.locale,
      },
    });
    render(CommandsView, {
      props: { sessions, t, onOpenFile: (path: string) => opened.push(path) },
    });
    const read = sessions.conversation.find(
      (entry) => entry.kind === 'tool' && entry.name === 'Read',
    );
    sessions.showToolCall(read?.kind === 'tool' ? read.id : null);

    const button = await screen.findByLabelText(/Makefile ansehen/);
    await fireEvent.click(button);

    expect(opened).toEqual(['/home/beispiel/Projekte/claude-code-tower/Makefile']);
  });

  it('stops the turn of a session that works and says so', async () => {
    const bridge = createExampleBridge();
    const shell = await bridge.loadAppShell();
    const t = createTranslate(shell.texts);
    const sessions = new SessionsState(bridge);
    await sessions.load();
    await sessions.select('beispiel-2');
    render(Console, {
      props: {
        sessions,
        terminals: new TerminalsState(bridge, fakeScreens().create),
        t,
        locale: shell.locale,
      },
    });

    expect(screen.getByText(t('background.shells.one', { count: '1' }))).toBeTruthy();
    await fireEvent.click(screen.getByLabelText(t('console.composer.stop_label')));

    expect(await screen.findByText(t('console.notice.turn_stopped'))).toBeTruthy();
    expect(sessions.selected?.state).toBe('yourTurn');
    expect(screen.queryByLabelText(t('console.composer.stop_label'))).toBeNull();
  });
});

describe('Console, work beside the turn', () => {
  /** Opens the list of the work beside the turn. */
  async function openBackground(t: ReturnType<typeof createTranslate>) {
    await fireEvent.click(
      await screen.findByRole('button', { name: new RegExp(t('background.title')) }),
    );
  }

  it('says that Claude works in the background once the turn is over', async () => {
    const { sessions, t } = await show('beispiel-2');
    expect(screen.queryByText(t('console.activity.background'))).toBeNull();

    // The turn ends, the shell of the example goes on.
    sessions.list = sessions.list.map((session) =>
      session.id === sessions.selectedId ? { ...session, state: 'yourTurn' } : session,
    );

    expect(await screen.findByText(t('console.activity.background'))).toBeTruthy();
    expect(screen.queryByText(t('console.activity.working'))).toBeNull();
  });

  it('stops one piece of work in the background and leaves the turn', async () => {
    const { sessions, t } = await show('beispiel-2');
    const description = 'make test im Hintergrund';

    await openBackground(t);
    await fireEvent.click(screen.getByLabelText(t('background.stop', { description })));

    await waitFor(() => expect(screen.queryByText(description)).toBeNull());
    expect(sessions.selected?.state).toBe('working');
    expect(screen.getByLabelText(t('console.composer.stop_label'))).toBeTruthy();
  });

  it('stops a subagent from the call that started it', async () => {
    const { sessions, t } = await show('beispiel-2');
    await fireEvent.click(screen.getByTitle(t('console.tool.open', { name: 'Agent' })));

    await fireEvent.click(await screen.findByText(t('console.tool.stop_task')));

    await waitFor(() => expect(screen.queryByText(t('console.tool.stop_task'))).toBeNull());
    expect(sessions.selected?.state).toBe('working');
  });

  /** The subagent of the example goes on in the background of the selected session. */
  function sendSubagentToBackground(sessions: SessionsState, description: string) {
    const call = sessions.conversation.find((entry) => entry.kind === 'tool' && entry.task);
    if (call?.kind !== 'tool' || !call.task) throw new Error('the example has no subagent');
    const task = {
      id: call.task,
      description,
      kind: 'local_agent',
      backgrounded: true,
      toolUseId: call.id,
    };
    sessions.list = sessions.list.map((session) =>
      session.id === sessions.selectedId
        ? { ...session, background: [...session.background, task] }
        : session,
    );
  }

  it('shows what a subagent in the background does on a click, and the conversation again', async () => {
    const { sessions, t } = await show('beispiel-2');
    sendSubagentToBackground(sessions, 'Sieh dich im Code um');

    await openBackground(t);
    await fireEvent.click(await screen.findByRole('button', { name: 'Sieh dich im Code um' }));

    expect(await screen.findByText(t('console.tool.steps'))).toBeTruthy();
    expect(screen.getByText(t('console.tool.stop_task'))).toBeTruthy();

    await fireEvent.keyDown(window, { key: 'Escape' });

    expect(sessions.toolCallId).toBeNull();
  });

  it('offers nothing to look at for work in the background that no call is known of', async () => {
    const { t } = await show('beispiel-2');
    await openBackground(t);

    expect(screen.getByText('make test im Hintergrund').tagName).toBe('SPAN');
  });

  it('offers to stop no call that started nothing that runs', async () => {
    const { t } = await show('beispiel-1');

    await fireEvent.click(screen.getAllByTitle(t('console.tool.open', { name: 'Bash' }))[0]!);

    await screen.findByText('Listet die Befehle des Makefiles auf');
    expect(screen.queryByText(t('console.tool.stop_task'))).toBeNull();
  });
});

describe('Console, permission mode', () => {
  async function showWithModes(sessionId: string) {
    const bridge = createExampleBridge();
    const shell = await bridge.loadAppShell();
    const t = createTranslate(shell.texts);
    const sessions = new SessionsState(bridge);
    await sessions.load();
    await sessions.select(sessionId);
    render(Console, {
      props: {
        sessions,
        terminals: new TerminalsState(bridge, fakeScreens().create),
        t,
        locale: shell.locale,
        modes: shell.permissionModes,
      },
    });

    return { sessions, t };
  }

  it('goes on to the next permission mode on Shift+Tab in the field', async () => {
    const { sessions, t } = await showWithModes('beispiel-1');
    const field = composer(t);
    expect(sessions.selected?.details.permissionMode).toBe('acceptEdits');

    const untaken = await fireEvent.keyDown(field, { key: 'Tab', shiftKey: true });

    // The key does not move the keyboard out of the field.
    expect(untaken).toBe(false);
    await waitFor(() => expect(sessions.selected?.details.permissionMode).toBe('plan'));
    expect(screen.getByLabelText(t('console.details.mode_menu')).textContent?.trim()).toBe(
      t('console.mode.plan'),
    );
  });

  it('leaves the permission mode alone on Tab without Shift and with other keys held', async () => {
    const { sessions, t } = await showWithModes('beispiel-1');
    const field = composer(t);

    await fireEvent.keyDown(field, { key: 'Tab' });
    await fireEvent.keyDown(field, { key: 'Tab', shiftKey: true, ctrlKey: true });

    expect(sessions.selected?.details.permissionMode).toBe('acceptEdits');
  });

  it('changes the permission mode from the menu below the field', async () => {
    const { sessions, t } = await showWithModes('beispiel-1');

    await fireEvent.click(screen.getByLabelText(t('console.details.mode_menu')));
    await fireEvent.click(screen.getByRole('menuitem', { name: t('console.mode.default') }));

    await waitFor(() => expect(sessions.selected?.details.permissionMode).toBe('default'));
  });

  it('says so if Claude Code refused a permission mode', async () => {
    const { sessions, t } = await showWithModes('beispiel-1');

    sessions.conversation = [
      { kind: 'notice', notice: { kind: 'modeRefused', mode: 'auto', reason: 'not here' } },
    ];

    expect(
      await screen.findByText(
        t('console.notice.mode_refused', { mode: t('console.mode.auto'), reason: 'not here' }),
      ),
    ).toBeTruthy();
  });

  it('stops the turn with Ctrl+X in the field, but cuts when text is selected', async () => {
    const bridge = createExampleBridge();
    const shell = await bridge.loadAppShell();
    const t = createTranslate(shell.texts);
    const sessions = new SessionsState(bridge);
    await sessions.load();
    await sessions.select('beispiel-2');
    render(Console, {
      props: {
        sessions,
        terminals: new TerminalsState(bridge, fakeScreens().create),
        t,
        locale: shell.locale,
      },
    });
    const field = screen.getByLabelText(t('console.composer.placeholder')) as HTMLTextAreaElement;

    await fireEvent.input(field, { target: { value: 'noch etwas' } });
    field.setSelectionRange(0, 4);
    await fireEvent.keyDown(field, { key: 'x', ctrlKey: true });
    expect(sessions.selected?.state).toBe('working');

    field.setSelectionRange(4, 4);
    await fireEvent.keyDown(field, { key: 'x', ctrlKey: true });

    expect(await screen.findByText(t('console.notice.turn_stopped'))).toBeTruthy();
    expect(sessions.selected?.state).toBe('yourTurn');
  });

  it('offers a jump to the end while the user reads further up, and takes them there', async () => {
    const { t } = await show('beispiel-1');
    const conversation = document.querySelector<HTMLElement>('.conversation')!;
    Object.defineProperty(conversation, 'scrollHeight', { configurable: true, value: 2000 });
    Object.defineProperty(conversation, 'clientHeight', { configurable: true, value: 500 });
    const scrollTo = vi.fn();
    conversation.scrollTo = scrollTo;
    expect(screen.queryByRole('button', { name: t('console.to_end') })).toBeNull();

    conversation.scrollTop = 1500;
    await fireEvent.scroll(conversation);
    await fireEvent.wheel(conversation, { deltaY: -120 });
    conversation.scrollTop = 600;
    await fireEvent.scroll(conversation);
    await fireEvent.click(screen.getByRole('button', { name: t('console.to_end') }));

    expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: 2000 }));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: t('console.to_end') })).toBeNull(),
    );
  });

  it('offers no jump when the conversation grows below the view', async () => {
    const { t } = await show('beispiel-1');
    const conversation = document.querySelector<HTMLElement>('.conversation')!;
    Object.defineProperty(conversation, 'scrollHeight', { configurable: true, value: 2000 });
    Object.defineProperty(conversation, 'clientHeight', { configurable: true, value: 500 });
    conversation.scrollTop = 1500;
    await fireEvent.scroll(conversation);

    // A waiting message got its height late: the end is farther away, the view did not move.
    Object.defineProperty(conversation, 'scrollHeight', { configurable: true, value: 2400 });
    await fireEvent.scroll(conversation);

    expect(screen.queryByRole('button', { name: t('console.to_end') })).toBeNull();
  });

  it('goes after the end when the layout pushes the view up, and offers no jump', async () => {
    const { t } = await show('beispiel-1');
    const conversation = document.querySelector<HTMLElement>('.conversation')!;
    Object.defineProperty(conversation, 'scrollHeight', { configurable: true, value: 2000 });
    Object.defineProperty(conversation, 'clientHeight', { configurable: true, value: 500 });
    const scrollTo = vi.fn();
    conversation.scrollTo = scrollTo;
    conversation.scrollTop = 1500;
    await fireEvent.scroll(conversation);

    // The field below got lower and a long message came: the view stands higher, the end is
    // out of sight, and the user touched nothing.
    Object.defineProperty(conversation, 'scrollHeight', { configurable: true, value: 2600 });
    conversation.scrollTop = 1300;
    await fireEvent.scroll(conversation);

    expect(screen.queryByRole('button', { name: t('console.to_end') })).toBeNull();
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 2600 });
  });

  it('lets the user leave the end with a swipe that glides on, and with Shift+Space', async () => {
    const { t } = await show('beispiel-1');
    const conversation = document.querySelector<HTMLElement>('.conversation')!;
    Object.defineProperty(conversation, 'scrollHeight', { configurable: true, value: 2000 });
    Object.defineProperty(conversation, 'clientHeight', { configurable: true, value: 500 });
    conversation.scrollTo = vi.fn();
    conversation.scrollTop = 1500;
    await fireEvent.scroll(conversation);

    // The finger is gone for two seconds, the view still glides.
    const now = vi.spyOn(performance, 'now').mockReturnValue(10_000);
    await fireEvent.touchStart(conversation, { touches: [{}] });
    await fireEvent.touchMove(conversation, { touches: [{}] });
    await fireEvent.touchEnd(conversation, { touches: [] });
    now.mockReturnValue(12_000);
    conversation.scrollTop = 900;
    await fireEvent.scroll(conversation);
    const toEnd = await screen.findByRole('button', { name: t('console.to_end') });

    // Back at the end, long after: Shift+Space pages up.
    now.mockReturnValue(60_000);
    conversation.scrollTop = 1500;
    await fireEvent.scroll(conversation);
    await waitFor(() => expect(toEnd.isConnected).toBe(false));
    await fireEvent.keyDown(window, { key: ' ', shiftKey: true });
    conversation.scrollTop = 1100;
    await fireEvent.scroll(conversation);

    expect(await screen.findByRole('button', { name: t('console.to_end') })).toBeTruthy();
    now.mockRestore();
  });

  it('goes after the end when the view is pushed up right after the user scrolled down to it', async () => {
    const { t } = await show('beispiel-1');
    const conversation = document.querySelector<HTMLElement>('.conversation')!;
    Object.defineProperty(conversation, 'scrollHeight', { configurable: true, value: 2000 });
    Object.defineProperty(conversation, 'clientHeight', { configurable: true, value: 500 });
    const scrollTo = vi.fn();
    conversation.scrollTo = scrollTo;
    await fireEvent.wheel(conversation, { deltaY: 120 });
    conversation.scrollTop = 1500;
    await fireEvent.scroll(conversation);

    conversation.scrollTop = 1350;
    await fireEvent.scroll(conversation);

    expect(screen.queryByRole('button', { name: t('console.to_end') })).toBeNull();
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 2000 });
  });

  it('goes back to the very end when the layout moved the view a little, but not under the hand', async () => {
    await show('beispiel-1');
    const conversation = document.querySelector<HTMLElement>('.conversation')!;
    Object.defineProperty(conversation, 'scrollHeight', { configurable: true, value: 2000 });
    Object.defineProperty(conversation, 'clientHeight', { configurable: true, value: 500 });
    const scrollTo = vi.fn();
    conversation.scrollTo = scrollTo;
    conversation.scrollTop = 1500;
    await fireEvent.scroll(conversation);
    scrollTo.mockClear();

    // Seen in the installed Tower: an entry above got lower, the last one higher. The end
    // is 29 px away, which still counts as "at the end", and the last lines are hidden.
    Object.defineProperty(conversation, 'scrollHeight', { configurable: true, value: 2005 });
    conversation.scrollTop = 1476;
    await fireEvent.scroll(conversation);
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 2005 });

    // The user turns the wheel a little: the view stays where they put it.
    scrollTo.mockClear();
    conversation.scrollTop = 1505;
    await fireEvent.scroll(conversation);
    await fireEvent.wheel(conversation, { deltaY: -30 });
    conversation.scrollTop = 1480;
    await fireEvent.scroll(conversation);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('goes after the end when the view was pushed up and all is as high as before', async () => {
    const { t } = await show('beispiel-1');
    const conversation = document.querySelector<HTMLElement>('.conversation')!;
    Object.defineProperty(conversation, 'scrollHeight', { configurable: true, value: 2000 });
    Object.defineProperty(conversation, 'clientHeight', { configurable: true, value: 500 });
    const scrollTo = vi.fn();
    conversation.scrollTo = scrollTo;
    conversation.scrollTop = 1500;
    await fireEvent.scroll(conversation);

    // Another session said something: the room around the conversation was drawn anew, the
    // view was higher for a moment and is as high as before when the scroll is told.
    conversation.scrollTop = 1350;
    await fireEvent.scroll(conversation);

    expect(screen.queryByRole('button', { name: t('console.to_end') })).toBeNull();
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 2000 });
  });

  it('goes after the end when the layout pushes the view up right after a click elsewhere', async () => {
    const { t } = await show('beispiel-1');
    const conversation = document.querySelector<HTMLElement>('.conversation')!;
    Object.defineProperty(conversation, 'scrollHeight', { configurable: true, value: 2000 });
    Object.defineProperty(conversation, 'clientHeight', { configurable: true, value: 500 });
    const scrollTo = vi.fn();
    conversation.scrollTo = scrollTo;
    conversation.scrollTop = 1500;
    await fireEvent.scroll(conversation);

    // The user picked the session in the list beside the conversation, or wrote in the field:
    // neither moves the view.
    await fireEvent.pointerDown(document.body);
    await fireEvent.pointerUp(window);
    await fireEvent.keyDown(composer(t), { key: 'ArrowUp' });
    Object.defineProperty(conversation, 'scrollHeight', { configurable: true, value: 2600 });
    conversation.scrollTop = 1300;
    await fireEvent.scroll(conversation);

    expect(screen.queryByRole('button', { name: t('console.to_end') })).toBeNull();
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 2600 });
  });

  it('goes after the end while the user clicks in a waiting message or opens a menu', async () => {
    const { t } = await show('beispiel-1');
    const conversation = document.querySelector<HTMLElement>('.conversation')!;
    Object.defineProperty(conversation, 'scrollHeight', { configurable: true, value: 2000 });
    Object.defineProperty(conversation, 'clientHeight', { configurable: true, value: 500 });
    const scrollTo = vi.fn();
    conversation.scrollTo = scrollTo;
    const pushedUp = async () => {
      conversation.scrollTop = 1500;
      await fireEvent.scroll(conversation);
      scrollTo.mockClear();
      conversation.scrollTop = 1300;
      await fireEvent.scroll(conversation);
    };

    // The menu of the right button takes the pointer: that it was let go is never told.
    await fireEvent.pointerDown(conversation, { button: 2 });
    await pushedUp();
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 2000 });

    // Text is marked in the field of a waiting message, the button is still down.
    const waiting = document.createElement('textarea');
    conversation.append(waiting);
    await fireEvent.pointerDown(waiting, { button: 0 });
    await pushedUp();
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 2000 });
    expect(screen.queryByRole('button', { name: t('console.to_end') })).toBeNull();

    // On the text of the conversation the button does drag the view.
    await fireEvent.pointerDown(conversation, { button: 0 });
    await pushedUp();
    expect(scrollTo).not.toHaveBeenCalled();
    expect(await screen.findByRole('button', { name: t('console.to_end') })).toBeTruthy();
  });

  it('offers to copy every answer that is written to the end', async () => {
    const { t } = await show('beispiel-1');

    const answers = document.querySelectorAll('.entry.assistant:not(.streaming)').length;
    expect(answers).toBeGreaterThan(0);
    expect(screen.getAllByRole('button', { name: t('console.answer.copy') })).toHaveLength(answers);
  });

  it('offers below each message of the user to copy it', async () => {
    const { t } = await show('beispiel-1');

    const sent = document.querySelectorAll('.sent');
    expect(sent.length).toBeGreaterThan(0);
    expect(sent.length).toBe(document.querySelectorAll('.entry.user').length);
    expect(screen.getAllByRole('button', { name: t('console.user.copy') })).toHaveLength(
      sent.length,
    );
  });
});
