// Tests for the parts the composer of the console is made of, each on its own.
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import { createExampleBridge } from './bridge';
import type { FileDrag } from './bridge';
import { EXAMPLE_DRAG_EVENT } from './bridge/example';
import ComposerAttachments from './ComposerAttachments.svelte';
import ComposerDropTarget from './ComposerDropTarget.svelte';
import { ComposerState, pasteLabel } from './composer.svelte';
import { createTranslate } from './i18n';
import QuickAnswers from './QuickAnswers.svelte';
import TemplatesPopup from './TemplatesPopup.svelte';

const SESSION = 'beispiel-1';

async function prepare() {
  const bridge = createExampleBridge();
  const shell = await bridge.loadAppShell();
  const t = createTranslate(shell.texts);

  return { bridge, t, locale: shell.locale, composer: new ComposerState(bridge) };
}

function png(bytes = 4): File {
  return new File([new Uint8Array(bytes)], 'shot.png', { type: 'image/png' });
}

function textClipboard(text: string): DataTransfer {
  return { items: [], getData: () => text } as unknown as DataTransfer;
}

describe('ComposerAttachments', () => {
  it('draws nothing while nothing goes along', async () => {
    const { composer, t, locale } = await prepare();

    const { container } = render(ComposerAttachments, {
      props: { composer, sessionId: SESSION, draft: '', t, locale, onDraft: () => {} },
    });

    expect(container.querySelector('.attachments')).toBeNull();
  });

  it('shows each image as a chip that can be taken away', async () => {
    const { composer, t, locale } = await prepare();
    await composer.add(SESSION, png());
    await composer.add(SESSION, png());
    render(ComposerAttachments, {
      props: { composer, sessionId: SESSION, draft: '', t, locale, onDraft: () => {} },
    });

    expect(screen.getByText(t('console.attachment.image', { number: '2' }))).toBeTruthy();
    await fireEvent.click(screen.getByLabelText(t('console.attachment.remove', { number: '1' })));

    await waitFor(() => expect(composer.images(SESSION)).toHaveLength(1));
    expect(screen.queryByText(t('console.attachment.image', { number: '2' }))).toBeNull();
  });

  it('says why an image could not be added, until the note is dismissed', async () => {
    const { composer, t, locale } = await prepare();
    await composer.add(SESSION, new File(['x'], 'a.pdf', { type: 'application/pdf' }));
    render(ComposerAttachments, {
      props: { composer, sessionId: SESSION, draft: '', t, locale, onDraft: () => {} },
    });

    expect(screen.getByRole('alert').textContent).toContain(t('console.attachment.not_an_image'));
    await fireEvent.click(screen.getByLabelText(t('console.attachment.dismiss')));

    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });

  it('shows a pasted text as a chip and lets the user look at it, and announces nothing', async () => {
    const { composer, t, locale } = await prepare();
    const text = 'Zeile\n'.repeat(30);
    const { insert } = composer.paste(SESSION, textClipboard(text), pasteLabel(t, locale));
    render(ComposerAttachments, {
      props: { composer, sessionId: SESSION, draft: insert!, t, locale, onDraft: () => {} },
    });

    expect(screen.queryByRole('status')).toBeNull();
    expect(document.querySelector('pre')).toBeNull();

    await fireEvent.click(screen.getByLabelText(t('console.paste.show', { number: '1' })));

    expect(document.querySelector('pre')?.textContent).toBe(text.trimEnd());
  });

  it('takes a pasted text away together with its placeholder', async () => {
    const { composer, t, locale } = await prepare();
    const { insert } = composer.paste(
      SESSION,
      textClipboard('x'.repeat(1200)),
      pasteLabel(t, locale),
    );
    const onDraft = vi.fn();
    render(ComposerAttachments, {
      props: { composer, sessionId: SESSION, draft: `Sieh: ${insert}`, t, locale, onDraft },
    });

    await fireEvent.click(screen.getByLabelText(t('console.paste.remove', { number: '1' })));

    expect(onDraft).toHaveBeenCalledWith('Sieh: ');
    expect(composer.pastes(SESSION, 'Sieh: ')).toEqual([]);
  });

  it('shows no chip for a pasted text whose placeholder was deleted', async () => {
    const { composer, t, locale } = await prepare();
    composer.paste(SESSION, textClipboard('x'.repeat(1200)), pasteLabel(t, locale));
    render(ComposerAttachments, {
      props: { composer, sessionId: SESSION, draft: 'gelöscht', t, locale, onDraft: () => {} },
    });

    expect(screen.queryByLabelText(t('console.paste.show', { number: '1' }))).toBeNull();
  });
});

describe('ComposerDropTarget', () => {
  function drag(detail: FileDrag) {
    window.dispatchEvent(new CustomEvent(EXAMPLE_DRAG_EVENT, { detail }));
  }

  it('shows where files land only while they are dragged', async () => {
    const { composer, t } = await prepare();
    render(ComposerDropTarget, {
      props: { composer, projectPath: '/work/tower', t, onInsert: () => {} },
    });
    expect(screen.queryByText(t('console.drop.title'))).toBeNull();

    drag({ kind: 'enter' });

    expect(await screen.findByText(t('console.drop.title'))).toBeTruthy();
  });

  it('hands on the mentions of dropped files, relative to the project', async () => {
    const { composer, t } = await prepare();
    const onInsert = vi.fn();
    render(ComposerDropTarget, { props: { composer, projectPath: '/work/tower', t, onInsert } });

    drag({ kind: 'drop', paths: ['/work/tower/Makefile', '/tmp/shot.png'] });

    await waitFor(() => expect(onInsert).toHaveBeenCalledWith('@Makefile @/tmp/shot.png '));
  });

  it('takes no more drops once it is gone', async () => {
    const { composer, t } = await prepare();
    const { unmount } = render(ComposerDropTarget, {
      props: { composer, projectPath: '/work/tower', t, onInsert: () => {} },
    });

    unmount();

    expect(composer.onDropped).toBeNull();
  });
});

describe('QuickAnswers', () => {
  it('sends an answer on a click', async () => {
    const { t } = await prepare();
    const onSend = vi.fn();
    render(QuickAnswers, { props: { t, onSend } });

    await fireEvent.click(screen.getByRole('button', { name: /Nein, stopp/ }));

    expect(onSend).toHaveBeenCalledWith(t('console.quick.stop'));
  });

  it('sends the answer with the number that is pressed with Alt', async () => {
    const { t } = await prepare();
    const onSend = vi.fn();
    render(QuickAnswers, { props: { t, onSend } });

    await fireEvent.keyDown(window, { code: 'Digit1', key: '1', altKey: true });
    await fireEvent.keyDown(window, { code: 'Digit3', key: '3', altKey: true });

    expect(onSend.mock.calls).toEqual([
      [t('console.quick.continue')],
      [t('console.quick.explain')],
    ]);
  });

  it('leaves other keys alone', async () => {
    const { t } = await prepare();
    const onSend = vi.fn();
    render(QuickAnswers, { props: { t, onSend } });

    await fireEvent.keyDown(window, { code: 'Digit1', key: '1' });
    await fireEvent.keyDown(window, { code: 'Digit1', key: '1', altKey: true, ctrlKey: true });
    await fireEvent.keyDown(window, { code: 'Digit4', key: '4', altKey: true });

    expect(onSend).not.toHaveBeenCalled();
  });
});

describe('TemplatesPopup', () => {
  async function open(draft = '') {
    const prepared = await prepare();
    const onPick = vi.fn();
    render(TemplatesPopup, {
      props: { composer: prepared.composer, draft, t: prepared.t, onPick, onClose: () => {} },
    });
    await fireEvent.click(screen.getByLabelText(prepared.t('console.templates.open')));
    await screen.findByText('Review');

    return { ...prepared, onPick };
  }

  it('lists the templates and hands the picked one on', async () => {
    const { onPick } = await open();

    await fireEvent.click(screen.getByText('Tests ergänzen'));

    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ name: 'Tests ergänzen' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('keeps the text of the field as a new template', async () => {
    const { composer, t } = await open('Mein neuer Text');

    await fireEvent.input(screen.getByLabelText(t('console.templates.name')), {
      target: { value: 'Neu' },
    });
    await fireEvent.click(screen.getByText(t('console.templates.save')));

    await screen.findByText('Neu');
    expect(composer.templates[2]).toEqual({ name: 'Neu', text: 'Mein neuer Text' });
  });

  it('offers to save only while the field has text', async () => {
    const { t } = await open('  ');

    expect((screen.getByText(t('console.templates.save')) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it('says why a template was not kept', async () => {
    const { t } = await open('Text');

    await fireEvent.input(screen.getByLabelText(t('console.templates.name')), {
      target: { value: 'review' },
    });
    await fireEvent.click(screen.getByText(t('console.templates.save')));

    expect((await screen.findByRole('alert')).textContent).toBe(
      t('console.templates.error.name_taken'),
    );
  });

  it('renames a template with Enter', async () => {
    const { composer, t } = await open();

    await fireEvent.click(screen.getByLabelText(t('console.templates.rename', { name: 'Review' })));
    const field = screen.getByLabelText(t('console.templates.new_name', { name: 'Review' }));
    await fireEvent.input(field, { target: { value: 'Durchsicht' } });
    await fireEvent.keyDown(field, { key: 'Enter' });

    await screen.findByText('Durchsicht');
    expect(composer.templates[0]?.name).toBe('Durchsicht');
  });

  it('deletes a template only on the second click', async () => {
    const { composer, t } = await open();
    const label = t('console.templates.remove', { name: 'Review' });

    await fireEvent.click(screen.getByLabelText(label));
    expect(composer.templates).toHaveLength(2);

    await fireEvent.click(screen.getByText(label));

    await waitFor(() =>
      expect(composer.templates.map((template) => template.name)).toEqual(['Tests ergänzen']),
    );
  });

  it('closes with Escape', async () => {
    await open();

    await fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});
