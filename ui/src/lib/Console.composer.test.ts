// The composer inside the console: quick answers, images, pasted texts, dropped files and
// templates, from the field to the message that goes out.
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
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
      expect(sent).toHaveBeenCalledWith(YOUR_TURN, 'Welche Farbe?', null, [
        { mediaType: 'image/png', data: 'AAAAAA==' },
      ]),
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

    await waitFor(() => expect(sent).toHaveBeenCalledWith(YOUR_TURN, '', null, expect.any(Array)));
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
      expect(sent).toHaveBeenCalledWith(
        YOUR_TURN,
        `Fasse zusammen: ${large}`,
        `Fasse zusammen: ${placeholder}`,
        [],
      ),
    );
    expect(await screen.findByText(`Fasse zusammen: ${placeholder}`)).toBeTruthy();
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
      expect(sent).toHaveBeenCalledWith(YOUR_TURN, `Fasse zusammen: ${large}`, withPaste, []),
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
