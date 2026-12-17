// The composer inside the console: quick answers, images, pasted texts, dropped files and
// templates, from the field to the message that goes out.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import Console from './Console.svelte';
import { createExampleBridge } from './bridge';
import type { Bridge } from './bridge';
import { EXAMPLE_DRAG_EVENT } from './bridge/example';
import { createTranslate } from './i18n';
import type { Kept } from './kept';
import { SessionsState } from './sessions.svelte';
import { TerminalsState } from './terminals.svelte';
import { fakeScreens } from './terminals.testing';

/** `beispiel-1` rests after its turn: it is the user's turn there. */
const YOUR_TURN = 'beispiel-1';
const WORKING = 'beispiel-2';

async function show(sessionId: string, bridge: Bridge = createExampleBridge(), kept?: Kept) {
  const shell = await bridge.loadAppShell();
  const t = createTranslate(shell.texts);
  const sessions = new SessionsState(bridge, () => {}, kept);
  await sessions.load();
  await sessions.select(sessionId);

  const terminals = new TerminalsState(bridge, fakeScreens().create);
  render(Console, { props: { sessions, terminals, t, locale: shell.locale } });

  return { sessions, t, bridge };
}

function field(t: ReturnType<typeof createTranslate>): HTMLTextAreaElement {
  return screen.getByLabelText(t('console.composer.placeholder')) as HTMLTextAreaElement;
}

function sendButton(t: ReturnType<typeof createTranslate>): HTMLButtonElement {
  return screen.getByRole('button', { name: t('console.composer.send') }) as HTMLButtonElement;
}

function png(): File {
  return new File([new Uint8Array(4)], 'shot.png', { type: 'image/png' });
}

function paste(target: HTMLElement, files: File[], text = '') {
  return fireEvent.paste(target, {
    clipboardData: {
      items: files.map((file) => ({ kind: 'file', type: file.type, getAsFile: () => file })),
      getData: () => text,
    },
  });
}

/** Claude Code suggests the next message of the selected session, or nothing with `null`. */
function suggest(sessions: SessionsState, suggestion: string | null) {
  sessions.list = sessions.list.map((session) =>
    session.id === sessions.selectedId ? { ...session, suggestion } : session,
  );
}

describe('the composer of the console', () => {
  it('offers quick answers once Claude Code suggests what to write, and a click sends one at once', async () => {
    const { t, bridge, sessions } = await show(YOUR_TURN);
    const sent = vi.spyOn(bridge, 'sendMessage');
    sessions.draft = 'halb geschrieben';
    suggest(sessions, 'Nimm Weg 1');

    await fireEvent.click(await screen.findByRole('button', { name: /Ja, mach weiter/ }));

    expect(sent).toHaveBeenCalledWith(YOUR_TURN, t('console.quick.continue'));
    expect(sessions.draft).toBe('halb geschrieben');
  });

  it('offers no quick answers as long as Claude Code suggests nothing', async () => {
    const { sessions, t } = await show(YOUR_TURN);
    suggest(sessions, null);

    await waitFor(() =>
      expect(screen.queryByRole('group', { name: t('console.quick.title') })).toBeNull(),
    );
  });

  it('offers no quick answers while Claude works', async () => {
    const { t } = await show(WORKING);

    expect(screen.queryByRole('group', { name: t('console.quick.title') })).toBeNull();
  });

  it('sends a pasted image along and shows a mark for it in the conversation', async () => {
    const { t, bridge, sessions } = await show(YOUR_TURN);
    const sent = vi.spyOn(bridge, 'sendComposedMessage');

    await paste(field(t), [png()]);
    await screen.findByText(t('console.attachment.image', { number: '1' }));
    sessions.draft = 'Welche Farbe?';
    await fireEvent.click(sendButton(t));

    await waitFor(() =>
      expect(sent).toHaveBeenCalledWith(YOUR_TURN, {
        text: 'Welche Farbe?',
        shownText: null,
        images: [{ mediaType: 'image/png', data: 'AAAAAA==' }],
        pastes: [],
      }),
    );
    expect(await screen.findByText(/Welche Farbe\?\s*\[Image #1\]/)).toBeTruthy();
    expect(screen.queryByText(t('console.attachment.image', { number: '1' }))).toBeNull();
  });

  it('can send an image without any text', async () => {
    const { t, bridge } = await show(YOUR_TURN);
    const sent = vi.spyOn(bridge, 'sendComposedMessage');
    expect(sendButton(t).disabled).toBe(true);

    await paste(field(t), [png()]);
    await waitFor(() => expect(sendButton(t).disabled).toBe(false));
    await fireEvent.click(sendButton(t));

    await waitFor(() =>
      expect(sent).toHaveBeenCalledWith(YOUR_TURN, expect.objectContaining({ text: '' })),
    );
  });

  it('has text and image back in the field if the message does not go out', async () => {
    const bridge = createExampleBridge();
    bridge.sendComposedMessage = () => Promise.reject({ kind: 'session', error: { kind: 'x' } });
    const { t, sessions } = await show(YOUR_TURN, bridge);

    await paste(field(t), [png()]);
    await screen.findByText(t('console.attachment.image', { number: '1' }));
    sessions.draft = 'Kommt nicht an';
    await fireEvent.click(sendButton(t));

    expect((await screen.findByRole('alert')).textContent).toContain(
      t('console.attachment.not_sent'),
    );
    expect(sessions.draft).toBe('Kommt nicht an');
    expect(screen.getByText(t('console.attachment.image', { number: '1' }))).toBeTruthy();
  });

  it('puts a placeholder for a large pasted text and sends the whole text', async () => {
    const { t, bridge, sessions } = await show(YOUR_TURN);
    const sent = vi.spyOn(bridge, 'sendComposedMessage');
    const large = Array.from({ length: 42 }, (_, index) => `Zeile ${index + 1}`).join('\n');
    const placeholder = `[Eingefügter Text #1 · Zeilen: 42 · Zeichen: ${large.length}]`;
    sessions.draft = 'Fasse zusammen:';

    await paste(field(t), [], large);

    expect(sessions.draft).toBe(`Fasse zusammen: ${placeholder}`);

    await fireEvent.click(sendButton(t));

    await waitFor(() =>
      expect(sent).toHaveBeenCalledWith(YOUR_TURN, {
        text: `Fasse zusammen: ${large}`,
        shownText: `Fasse zusammen: ${placeholder}`,
        images: [],
        pastes: [{ number: 1, placeholder, text: large }],
      }),
    );
    // The conversation shows the placeholder, which shows the whole text when clicked.
    const look = await screen.findByRole('button', { name: placeholder });
    expect(look.closest('.entry')?.textContent).toBe(`Fasse zusammen: ${placeholder}`);
    await fireEvent.click(look);
    expect(look.closest('.entry')?.querySelector('pre')?.textContent).toBe(large);
  });

  it('takes a pasted text back with Ctrl+Z and brings it again, to be sent in full', async () => {
    const { t, bridge, sessions } = await show(YOUR_TURN);
    const sent = vi.spyOn(bridge, 'sendComposedMessage');
    const large = 'x'.repeat(1500);
    sessions.draft = 'Fasse zusammen:';
    await paste(field(t), [], large);
    const withPaste = sessions.draft;

    await fireEvent.keyDown(field(t), { key: 'z', ctrlKey: true });
    expect(sessions.draft).toBe('Fasse zusammen:');

    await fireEvent.keyDown(field(t), { key: 'Z', ctrlKey: true, shiftKey: true });
    expect(sessions.draft).toBe(withPaste);

    await fireEvent.click(sendButton(t));
    await waitFor(() =>
      expect(sent).toHaveBeenCalledWith(
        YOUR_TURN,
        expect.objectContaining({ text: `Fasse zusammen: ${large}`, shownText: withPaste }),
      ),
    );
  });

  it('brings a pasted text back that was taken away at its chip', async () => {
    const { t, sessions } = await show(YOUR_TURN);
    await paste(field(t), [], 'x'.repeat(1500));
    const withPaste = sessions.draft;
    const remove = document.querySelector<HTMLElement>('.attachments .text .remove');
    await fireEvent.click(remove!);
    expect(sessions.draft).toBe('');

    await fireEvent.keyDown(field(t), { key: 'z', ctrlKey: true });

    expect(sessions.draft).toBe(withPaste);
    expect(sessions.composer.pastes(YOUR_TURN, sessions.draft)).toHaveLength(1);
  });

  it('does not bring back a message that was sent', async () => {
    const { t, sessions } = await show(YOUR_TURN);
    await fireEvent.input(field(t), { target: { value: 'Los' } });
    await fireEvent.click(sendButton(t));

    await fireEvent.keyDown(field(t), { key: 'z', ctrlKey: true });

    expect(sessions.draft).toBe('');
  });

  it('leaves a small pasted text to the field', async () => {
    const { t, sessions } = await show(YOUR_TURN);

    const notPrevented = await paste(field(t), [], 'kurz');

    expect(notPrevented).toBe(true);
    expect(sessions.draft).toBe('');
  });

  it('keeps a draft across a restart with the pasted text in full', async () => {
    const stored = new Map<string, string>();
    const kept: Kept = {
      read: (name) => stored.get(name) ?? null,
      write: (name, value) => void stored.set(name, value),
    };
    const { t } = await show(YOUR_TURN, createExampleBridge(), kept);
    const large = 'x'.repeat(1500);

    await paste(field(t), [], large);

    expect(JSON.parse(stored.get('drafts') ?? '{}')).toEqual({ [YOUR_TURN]: large });
  });

  it('puts the mentions of dropped files into the message', async () => {
    const { sessions } = await show(YOUR_TURN);
    const project = sessions.selected!.projectPath;
    sessions.draft = 'Sieh dir an:';

    window.dispatchEvent(
      new CustomEvent(EXAMPLE_DRAG_EVENT, {
        detail: { kind: 'drop', paths: [`${project}/Makefile`, '/tmp/my shot.png'] },
      }),
    );

    await waitFor(() => expect(sessions.draft).toBe('Sieh dir an: @Makefile @"/tmp/my shot.png" '));
  });

  it('puts a picked template into the field', async () => {
    const { t, sessions } = await show(YOUR_TURN);

    await fireEvent.click(screen.getByLabelText(t('console.templates.open')));
    await fireEvent.click(await screen.findByText('Review'));

    expect(sessions.draft).toMatch(/^Sieh dir den Diff an/);
  });
});

describe('Console, editing a message that waits', () => {
  const large = Array.from({ length: 42 }, (_, index) => `Zeile ${index + 1}`).join('\n');
  const placeholder = `[Eingefügter Text #1 · Zeilen: 42 · Zeichen: ${large.length}]`;

  /** A message with an image and a large text waits, and is being edited. */
  async function edit() {
    const shown = await show(WORKING);
    const { t, sessions } = shown;
    await paste(field(t), [png()]);
    await screen.findByText(t('console.attachment.image', { number: '1' }));
    sessions.draft = 'Lies das:';
    await paste(field(t), [], large);
    await fireEvent.click(sendButton(t));
    await waitFor(() => expect(sessions.selected?.queued).toHaveLength(2));

    await fireEvent.click(screen.getAllByRole('button', { name: t('console.edit_queued') })[1]!);
    const editor = await screen.findByRole('textbox', { name: t('console.edit_queued_field') });

    return { ...shown, editor: editor as HTMLTextAreaElement };
  }

  const inEditor = () => within(document.querySelector<HTMLElement>('.editor')!);

  it('shows its large text as a placeholder and its image, and keeps both', async () => {
    const { t, bridge, editor, sessions } = await edit();
    const saved = vi.spyOn(bridge, 'saveQueued');
    expect(editor.value).toBe(`Lies das: ${placeholder}`);
    expect(inEditor().getByText(t('console.attachment.image', { number: '1' }))).toBeTruthy();
    expect(inEditor().getByText(t('console.paste.chip', { number: '1' }))).toBeTruthy();

    await fireEvent.input(editor, { target: { value: `Prüf das: ${placeholder}` } });
    await fireEvent.keyDown(editor, { key: 'Enter' });

    await waitFor(() =>
      expect(saved).toHaveBeenCalledWith(WORKING, {
        text: `Prüf das: ${large}`,
        shownText: `Prüf das: ${placeholder}`,
        images: [{ mediaType: 'image/png', data: 'AAAAAA==' }],
        pastes: [{ number: 1, placeholder, text: large }],
      }),
    );
    await waitFor(() =>
      expect(sessions.selected?.queued[1]).toBe(`Prüf das: ${placeholder}\n[Image #1]`),
    );
  });

  it('takes another image and another large text, apart from the next message', async () => {
    const { t, editor, sessions } = await edit();

    await paste(editor, [png()]);
    await paste(editor, [], large);

    expect(
      await inEditor().findByText(t('console.attachment.image', { number: '2' })),
    ).toBeTruthy();
    expect(editor.value).toContain('#2 ·');
    expect(sessions.draft).toBe('');
    expect(sessions.composer.images(WORKING)).toHaveLength(0);
  });

  it('can be left with nothing but its image', async () => {
    const { t, editor } = await edit();
    const save = inEditor().getByText(t('console.save_queued')) as HTMLButtonElement;

    await fireEvent.input(editor, { target: { value: '' } });
    expect(save.disabled).toBe(false);
    await fireEvent.click(
      inEditor().getByLabelText(t('console.attachment.remove', { number: '1' })),
    );

    expect(save.disabled).toBe(true);
  });

  it('has everything back in the field if the core does not take it', async () => {
    const { t, bridge, editor } = await edit();
    bridge.saveQueued = () =>
      Promise.reject({ kind: 'attachment', error: { kind: 'tooMany', most: 10 } });

    await fireEvent.keyDown(editor, { key: 'Enter' });

    expect((await inEditor().findByRole('alert')).textContent).toContain('10');
    expect(editor.value).toBe(`Lies das: ${placeholder}`);
    expect(inEditor().getByText(t('console.attachment.image', { number: '1' }))).toBeTruthy();
    expect(screen.getAllByRole('alert')).toHaveLength(1);
  });

  it('takes back with Ctrl+Z what was pasted into it', async () => {
    const { editor } = await edit();
    const before = editor.value;
    await paste(editor, [], large);

    await fireEvent.keyDown(editor, { key: 'z', ctrlKey: true });

    expect(editor.value).toBe(before);
  });

  it('gets dropped files as long as the user writes there', async () => {
    const { t, editor, sessions } = await edit();

    await fireEvent.focus(editor);
    sessions.composer.onDropped?.([`${sessions.selected!.projectPath}/Makefile`]);
    await waitFor(() => expect(editor.value).toContain('Makefile'));
    expect(sessions.draft).toBe('');

    await fireEvent.focus(field(t));
    sessions.composer.onDropped?.([`${sessions.selected!.projectPath}/README.md`]);
    await waitFor(() => expect(sessions.draft).toContain('README.md'));
  });

  it('asks for the message again if the window is drawn anew meanwhile', async () => {
    const { bridge } = await edit();
    const { SessionsState } = await import('./sessions.svelte');
    const again = new SessionsState(bridge);

    await again.load();
    await again.select(WORKING);

    await waitFor(() => expect(again.editedIndex).toBe(1));
    expect(again.editedText).toBe(`Lies das: ${placeholder}`);
  });
});
