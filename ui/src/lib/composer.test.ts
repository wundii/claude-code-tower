import { describe, expect, it } from 'vitest';
import { createExampleBridge } from './bridge';
import type { Bridge, FileDrag, Template } from './bridge';
import { EXAMPLE_DRAG_EVENT, EXAMPLE_MOST_IMAGE_BYTES, EXAMPLE_TEMPLATES } from './bridge/example';
import {
  ComposerState,
  insertedAt,
  pasteLabel,
  problemText,
  templateErrorText,
  withTemplate,
} from './composer.svelte';
import { createTranslate } from './i18n';
import type { Describe } from './pastedText';

const SESSION = 'beispiel-1';
const describeIt: Describe = (number, lines, characters) =>
  `[Text #${number} ${lines}/${characters}]`;

function png(bytes = 4): File {
  return new File([new Uint8Array(bytes)], 'shot.png', { type: 'image/png' });
}

/** What the clipboard hands over: files and a text. */
function clipboard(files: File[], text = ''): DataTransfer {
  return {
    items: files.map((file) => ({ kind: 'file', type: file.type, getAsFile: () => file })),
    getData: () => text,
  } as unknown as DataTransfer;
}

function drag(detail: FileDrag) {
  window.dispatchEvent(new CustomEvent(EXAMPLE_DRAG_EVENT, { detail }));
}

async function translate() {
  const shell = await createExampleBridge().loadAppShell();
  return createTranslate(shell.texts);
}

describe('ComposerState', () => {
  it('attaches a pasted image with a preview and its data as base64', async () => {
    const composer = new ComposerState(createExampleBridge());

    await composer.add(SESSION, png());

    const [image] = composer.images(SESSION);
    expect(image?.mediaType).toBe('image/png');
    expect(image?.url.startsWith('data:image/png;base64,')).toBe(true);
    expect(image?.data).toBe('AAAAAA==');
    expect(composer.images('beispiel-2')).toEqual([]);
  });

  it('takes an image out of the clipboard and tells the caller to paste nothing else', async () => {
    const composer = new ComposerState(createExampleBridge());

    const result = composer.paste(SESSION, clipboard([png()]), describeIt);

    expect(result).toEqual({ handled: true, insert: null });
    await expect.poll(() => composer.images(SESSION).length).toBe(1);
  });

  it('reads the image from the clipboard itself if the paste comes without its data', async () => {
    const composer = new ComposerState(createExampleBridge(), () => Promise.resolve([png()]));

    const result = composer.paste(SESSION, clipboard([]), describeIt);

    expect(result).toEqual({ handled: false, insert: null });
    await expect.poll(() => composer.images(SESSION).length).toBe(1);
  });

  it('does not ask the clipboard if the paste brought a text', async () => {
    let asked = 0;
    const composer = new ComposerState(createExampleBridge(), () => {
      asked += 1;
      return Promise.resolve([png()]);
    });

    composer.paste(SESSION, clipboard([], 'just a line'), describeIt);

    expect(asked).toBe(0);
    expect(composer.images(SESSION)).toEqual([]);
  });

  it('leaves a small pasted text to the browser', () => {
    const composer = new ComposerState(createExampleBridge());

    const result = composer.paste(SESSION, clipboard([], 'just a line'), describeIt);

    expect(result).toEqual({ handled: false, insert: null });
  });

  it('puts a small pasted text in itself without the line ends at its end', () => {
    const composer = new ComposerState(createExampleBridge());

    const result = composer.paste(SESSION, clipboard([], 'just a line \r\n\n  \n'), describeIt);

    expect(result).toEqual({ handled: true, insert: 'just a line' });
  });

  it('leaves a paste of nothing but line ends to the browser', () => {
    const composer = new ComposerState(createExampleBridge());

    const result = composer.paste(SESSION, clipboard([], '\n\n'), describeIt);

    expect(result).toEqual({ handled: false, insert: null });
  });

  it('keeps a large pasted text aside without the line ends at its end', () => {
    const composer = new ComposerState(createExampleBridge());
    const text = `${'x'.repeat(1500)}\n\n`;

    composer.paste(SESSION, clipboard([], text), describeIt);

    expect(composer.expandedDraft(SESSION, 'see [Text #1 1/1500]')).toBe(`see ${'x'.repeat(1500)}`);
  });

  it('keeps a large pasted text aside and hands out its placeholder', () => {
    const composer = new ComposerState(createExampleBridge());
    const text = 'x'.repeat(1500);

    const result = composer.paste(SESSION, clipboard([], text), describeIt);

    expect(result).toEqual({ handled: true, insert: '[Text #1 1/1500]' });
    expect(composer.pastes(SESSION, 'see [Text #1 1/1500]')).toHaveLength(1);
    expect(composer.expandedDraft(SESSION, 'see [Text #1 1/1500]')).toBe(`see ${text}`);
  });

  it('refuses an image that is too large and says why', async () => {
    const composer = new ComposerState(createExampleBridge());

    await composer.add(SESSION, png(EXAMPLE_MOST_IMAGE_BYTES + 1));

    expect(composer.images(SESSION)).toEqual([]);
    expect(composer.problem).toEqual({
      kind: 'attachment',
      error: { kind: 'tooLarge', mostBytes: EXAMPLE_MOST_IMAGE_BYTES },
    });
  });

  it('takes an image away again', async () => {
    const composer = new ComposerState(createExampleBridge());
    await composer.add(SESSION, png());
    await composer.add(SESSION, png());
    const [first, second] = composer.images(SESSION);

    composer.remove(SESSION, first!.id);

    expect(composer.images(SESSION)).toEqual([second]);
  });

  it('puts a message together: full text to send, placeholder to show, images along', async () => {
    const composer = new ComposerState(createExampleBridge());
    await composer.add(SESSION, png());
    const { insert } = composer.paste(SESSION, clipboard([], 'a\n'.repeat(20)), describeIt);

    const composed = composer.compose(SESSION, `Look: ${insert}`);

    expect(composed.text).toBe(`Look: ${'a\n'.repeat(19)}a`);
    expect(composed.shown).toBe(`Look: ${insert}`);
    expect(composed.images).toHaveLength(1);
    expect(composer.images(SESSION)).toEqual([]);
    expect(composer.pastes(SESSION, `Look: ${insert}`)).toEqual([]);
  });

  it('shows nothing else than the text if nothing large was pasted', () => {
    const composer = new ComposerState(createExampleBridge());

    expect(composer.compose(SESSION, 'Hello')).toEqual({
      text: 'Hello',
      shown: null,
      images: [],
      pastes: [],
    });
  });

  it('does not send a pasted text whose placeholder was deleted', () => {
    const composer = new ComposerState(createExampleBridge());
    composer.paste(SESSION, clipboard([], 'x'.repeat(2000)), describeIt);

    const composed = composer.compose(SESSION, 'I changed my mind');

    expect(composed).toMatchObject({ text: 'I changed my mind', shown: null, pastes: [] });
  });

  it('has images and pasted texts back if the message did not go out', async () => {
    const composer = new ComposerState(createExampleBridge());
    await composer.add(SESSION, png());
    const { insert } = composer.paste(SESSION, clipboard([], 'x'.repeat(2000)), describeIt);
    const composed = composer.compose(SESSION, insert!);

    composer.putBack(SESSION, composed, { kind: 'session', error: { kind: 'unknownSession' } });

    expect(composer.images(SESSION)).toHaveLength(1);
    expect(composer.pastes(SESSION, insert!)).toHaveLength(1);
    expect(composer.problem).toEqual({ kind: 'notSent' });
  });

  it('says which image stopped a message', () => {
    const composer = new ComposerState(createExampleBridge());

    composer.putBack(
      SESSION,
      { text: '', shown: null, images: [], pastes: [] },
      { kind: 'attachment', error: { kind: 'notAnImage' } },
    );

    expect(composer.problem).toEqual({ kind: 'attachment', error: { kind: 'notAnImage' } });
  });

  it('forgets what waited for a session that was closed', async () => {
    const bridge = createExampleBridge();
    const composer = new ComposerState(bridge);
    await composer.add('beispiel-3', png());

    await bridge.closeSession('beispiel-3', true);

    expect(composer.images('beispiel-3')).toEqual([]);
  });

  it('knows while files are dragged over the window and hands on what was dropped', () => {
    const composer = new ComposerState(createExampleBridge());
    const dropped: string[][] = [];
    composer.onDropped = (paths) => dropped.push(paths);

    drag({ kind: 'enter' });
    expect(composer.dragging).toBe(true);

    drag({ kind: 'leave' });
    expect(composer.dragging).toBe(false);

    drag({ kind: 'enter' });
    drag({ kind: 'drop', paths: ['/tmp/a.png'] });
    expect(composer.dragging).toBe(false);
    expect(dropped).toEqual([['/tmp/a.png']]);
  });

  it('mentions files relative to the project, as the core says', async () => {
    const composer = new ComposerState(createExampleBridge());

    const text = await composer.mention('/work/tower', [
      '/work/tower/src/main.rs',
      '/tmp/my shot.png',
    ]);

    expect(text).toBe('@src/main.rs @"/tmp/my shot.png" ');
  });

  it('reads, adds, renames and removes templates', async () => {
    const composer = new ComposerState(createExampleBridge());
    await composer.loadTemplates();
    expect(composer.templates).toEqual(EXAMPLE_TEMPLATES);

    expect(await composer.addTemplate('Neu', 'Text')).toBeNull();
    expect(await composer.renameTemplate('Neu', 'Anders')).toBeNull();
    expect(await composer.removeTemplate('Review')).toBeNull();

    expect(composer.templates.map((template) => template.name)).toEqual([
      'Tests ergänzen',
      'Anders',
    ]);
  });

  it('hands back why a template was not kept and leaves the list as it is', async () => {
    const composer = new ComposerState(createExampleBridge());
    await composer.loadTemplates();

    expect(await composer.addTemplate('review', 'Text')).toEqual({ kind: 'nameTaken' });
    expect(await composer.addTemplate(' ', 'Text')).toEqual({ kind: 'blankName' });
    expect(await composer.addTemplate('Leer', ' ')).toEqual({ kind: 'blankText' });
    expect(composer.templates).toEqual(EXAMPLE_TEMPLATES);
  });
});

describe('the example bridge as the composer needs it', () => {
  it('shows a mark for each image and the placeholder instead of the pasted text', async () => {
    const bridge: Bridge = createExampleBridge();

    await bridge.sendComposedMessage(SESSION, {
      text: 'full text',
      shownText: 'short',
      images: [{ mediaType: 'image/png', data: 'AAAA' }],
      pastes: [],
    });

    const conversation = (await bridge.loadConversation(SESSION)) ?? [];
    const sent = conversation[conversation.length - 2];
    expect(sent).toMatchObject({ kind: 'user', text: 'short\n[Image #1]' });
  });
});

describe('texts of the composer', () => {
  const template: Template = { name: 'Review', text: 'Sieh dir das an.' };

  it('puts a template into an empty field as it is and after a text with a gap', () => {
    expect(withTemplate('  ', template)).toBe('Sieh dir das an.');
    expect(withTemplate('Schon da\n', template)).toBe('Schon da\n\nSieh dir das an.');
  });

  it('inserts at the caret and keeps a mention from sticking to the word before', () => {
    expect(insertedAt('', 0, 0, '@a.rs ')).toBe('@a.rs ');
    expect(insertedAt('Sieh dir', 8, 8, '@a.rs ')).toBe('Sieh dir @a.rs ');
    expect(insertedAt('Sieh  an', 5, 5, '@a.rs ')).toBe('Sieh @a.rs  an');
    expect(insertedAt('Ersetze DAS hier', 8, 11, 'X')).toBe('Ersetze X hier');
  });

  it('writes the numbers of a placeholder for the locale', async () => {
    const t = await translate();

    expect(pasteLabel(t, 'de')(2, 42, 3180)).toBe(
      '[Eingefügter Text #2 · Zeilen: 42 · Zeichen: 3.180]',
    );
  });

  it('names the limit of an image in megabytes', async () => {
    const t = await translate();

    expect(
      problemText(t, 'de', {
        kind: 'attachment',
        error: { kind: 'tooLarge', mostBytes: 3_700_000 },
      }),
    ).toBe(t('console.attachment.too_large', { megabytes: '3,7' }));
    expect(problemText(t, 'de', { kind: 'notSent' })).toBe(t('console.attachment.not_sent'));
    expect(problemText(t, 'de', { kind: 'attachment', error: { kind: 'tooMany', most: 10 } })).toBe(
      t('console.attachment.too_many', { most: '10' }),
    );
  });

  it('has a wording for every reason a template is refused', async () => {
    const t = await translate();

    expect(templateErrorText(t, { kind: 'nameTaken' })).toBe(
      t('console.templates.error.name_taken'),
    );
    expect(templateErrorText(t, { kind: 'nameTooLong', most: 60 })).toContain('60');
    expect(templateErrorText(t, { kind: 'storage' })).toBe(t('console.templates.error.storage'));
  });
});
