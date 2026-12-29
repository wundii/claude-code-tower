// What the field to write in has besides its text: the images that go along with the next
// message of each session, the large texts that were pasted into it, whether files are being
// dragged over the window, and the user's templates. Images are kept in memory only: a
// restart of Tower drops those not sent yet.

import type {
  AttachmentError,
  Bridge,
  ImageAttachment,
  Locale,
  Outgoing,
  SendError,
  Template,
  TemplateError,
} from './bridge';
import { readClipboardImages } from './clipboardImages';
import type { ReadClipboardImages } from './clipboardImages';
import type { Translate } from './i18n';
import {
  characterCount,
  expanded,
  isLarge,
  lineCount,
  pasted,
  present,
  withoutTrailingBreaks,
} from './pastedText';
import type { Describe, PastedText } from './pastedText';

/** An image that waits to be sent with the next message. */
export interface AttachedImage extends ImageAttachment {
  /** Tells the images of a message apart. */
  id: number;
  /** The image as a `data:` URL, for its small preview. */
  url: string;
}

/** Why the last thing the user did with images did not work. */
export type ComposerProblem = { kind: 'attachment'; error: AttachmentError } | { kind: 'notSent' };

/** What the paste into the field was taken for. */
export interface PasteResult {
  /** The composer took it; the browser must not paste it as well. */
  handled: boolean;
  /** What goes into the field in its place, if anything. */
  insert: string | null;
}

/** A message as it goes out, with what the composer added to the text of the field. */
export interface Composed {
  /** The text Claude Code gets: every placeholder replaced by its pasted text. */
  text: string;
  /** What the conversation shows in its place, or `null` if that is the same text. */
  shown: string | null;
  images: AttachedImage[];
  pastes: PastedText[];
}

/**
 * The id under which the images and pasted texts of the waiting message are kept that is
 * being edited in the session, apart from those of its next message.
 */
export function editOf(sessionId: string): string {
  return `edit ${sessionId}`;
}

/** The message as the core takes it. */
export function outgoing(composed: Composed): Outgoing {
  return {
    text: composed.text,
    shownText: composed.shown,
    images: composed.images.map(({ mediaType, data }) => ({ mediaType, data })),
    pastes: composed.pastes.map(({ number, placeholder, text }) => ({
      number,
      placeholder,
      text,
    })),
  };
}

/** Reads a file in as a `data:` URL. */
function dataUrlOf(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('the file could not be read'));
    reader.readAsDataURL(file);
  });
}

/** The largest number the core takes for the size of a file. */
const MOST_COUNTED_BYTES = 0xffffffff;

export class ComposerState {
  /** The user's templates, in the order they were added. */
  templates = $state.raw<Template[]>([]);
  /** Files are being dragged over the window right now. */
  dragging = $state(false);
  /** What went wrong last, until the user does the next thing. */
  problem = $state<ComposerProblem | null>(null);
  /** The message it went wrong with, by the id its images are kept under. */
  problemAt = $state<string | null>(null);
  /** Is called with the paths of files that were dropped onto the window. */
  onDropped: ((paths: string[]) => void) | null = null;

  /** The images that wait to be sent, by session id. */
  #images = $state<Record<string, AttachedImage[]>>({});
  /** The large texts pasted into the next message, by session id. */
  #pastes = $state<Record<string, PastedText[]>>({});
  #nextId = 1;
  readonly #bridge: Bridge;
  readonly #readClipboardImages: ReadClipboardImages;

  constructor(bridge: Bridge, readImages: ReadClipboardImages = readClipboardImages) {
    this.#bridge = bridge;
    this.#readClipboardImages = readImages;

    bridge.onFilesDragged((drag) => {
      this.dragging = drag.kind === 'enter';
      if (drag.kind === 'drop' && drag.paths.length > 0) this.onDropped?.(drag.paths);
    });
    bridge.onSessionClosed((id) => {
      for (const message of [id, editOf(id)]) this.clear(message);
    });
  }

  /**
   * Takes in a message that was put together before, so it can be edited, and hands out its
   * text as it stands in the field. `id` is the one of [`editOf`].
   */
  takeIn(id: string, message: Outgoing): string {
    this.#images[id] = message.images.map((image) => ({
      ...image,
      id: this.#nextId++,
      url: `data:${image.mediaType};base64,${image.data}`,
    }));
    this.#pastes[id] = message.pastes.map((paste) => ({
      ...paste,
      lines: lineCount(paste.text),
      characters: characterCount(paste.text),
    }));
    this.problem = null;

    return message.shownText ?? message.text;
  }

  /** Drops what goes along with the message. */
  clear(id: string): void {
    delete this.#images[id];
    delete this.#pastes[id];
  }

  /** The session goes on under a new id: what goes along with its messages comes with it. */
  renew(formerId: string, id: string): void {
    for (const [from, to] of [
      [formerId, id],
      [editOf(formerId), editOf(id)],
    ] as const) {
      if (this.#images[from]) this.#images[to] = this.#images[from];
      if (this.#pastes[from]) this.#pastes[to] = this.#pastes[from];
      this.clear(from);
    }
  }

  /** The images that go along with the next message of the session. */
  images(sessionId: string | null): AttachedImage[] {
    return sessionId === null ? [] : (this.#images[sessionId] ?? []);
  }

  /** The large texts pasted into the session's draft whose placeholder still stands in it. */
  pastes(sessionId: string | null, draft: string): PastedText[] {
    return sessionId === null ? [] : present(this.#pastes[sessionId] ?? [], draft);
  }

  /** The draft as Claude Code would get it: every placeholder replaced by its text. */
  expandedDraft(sessionId: string, draft: string): string {
    return expanded(draft, this.#pastes[sessionId] ?? []);
  }

  /**
   * Looks at what is pasted into the field. Images become attachments; a large text is kept
   * aside and a placeholder, made by `describe`, goes into the field in its place. All else
   * is left to the browser. A paste that brings neither is looked up in the clipboard itself:
   * WebKitGTK does not hand a screenshot to the paste event.
   */
  paste(sessionId: string | null, data: DataTransfer | null, describe: Describe): PasteResult {
    if (sessionId === null || data === null) return { handled: false, insert: null };

    const files = [...data.items]
      .filter((item) => item.kind === 'file' && item.type.startsWith('image/'))
      .map((item) => item.getAsFile())
      .filter((file) => file !== null);
    if (files.length > 0) {
      void this.#addAll(sessionId, files);
      return { handled: true, insert: null };
    }

    const copied = data.getData('text/plain');
    if (copied === '') void this.#addFromClipboard(sessionId);
    const text = withoutTrailingBreaks(copied);
    if (!isLarge(text)) {
      // Without the line ends at its end, the composer puts the text in itself.
      const cut = text !== copied && text !== '';
      return cut ? { handled: true, insert: text } : { handled: false, insert: null };
    }

    return { handled: true, insert: this.keep(sessionId, text, describe) };
  }

  /**
   * Keeps a text aside that goes along with the session's next message, and hands out the
   * placeholder that has to stand in the field for it.
   */
  keep(sessionId: string, text: string, describe: Describe): string {
    const paste = pasted(text, this.#pastes[sessionId] ?? [], describe);
    this.#pastes[sessionId] = [...(this.#pastes[sessionId] ?? []), paste];
    this.problem = null;

    return paste.placeholder;
  }

  /** Attaches the images the clipboard holds, for a paste that came without its data. */
  async #addFromClipboard(sessionId: string): Promise<void> {
    const images = await this.#readClipboardImages();
    await this.#addAll(sessionId, images);
  }

  /** One after the other, so each image counts for the limit of the next. */
  async #addAll(sessionId: string, files: Blob[]): Promise<void> {
    for (const file of files) await this.add(sessionId, file);
  }

  /** Adds an image to the next message of the session, if the core lets it go along. */
  async add(sessionId: string, file: Blob): Promise<void> {
    this.problem = null;
    const already = this.images(sessionId).length;

    try {
      await this.#bridge.checkImage(file.type, Math.min(file.size, MOST_COUNTED_BYTES), already);
    } catch (error) {
      this.#fail(sessionId, { kind: 'attachment', error: error as AttachmentError });
      return;
    }

    let url: string;
    try {
      url = await dataUrlOf(file);
    } catch {
      this.#fail(sessionId, { kind: 'attachment', error: { kind: 'broken' } });
      return;
    }

    const image: AttachedImage = {
      id: this.#nextId++,
      mediaType: file.type,
      data: url.slice(url.indexOf(',') + 1),
      url,
    };
    this.#images[sessionId] = [...this.images(sessionId), image];
  }

  /** Takes one image away again. */
  remove(sessionId: string, imageId: number): void {
    this.problem = null;
    this.#images[sessionId] = this.images(sessionId).filter((image) => image.id !== imageId);
  }

  /**
   * Puts the session's next message together from the draft and hands it out with its
   * images. The session has neither images nor pasted texts after that.
   */
  compose(sessionId: string | null, draft: string): Composed {
    const images = this.images(sessionId);
    const pastes = this.pastes(sessionId, draft);
    if (sessionId !== null) this.clear(sessionId);
    this.problem = null;

    return {
      text: expanded(draft, pastes),
      shown: pastes.length > 0 ? draft : null,
      images,
      pastes,
    };
  }

  /** The message did not go out: its images and pasted texts are back, with the reason. */
  putBack(sessionId: string, composed: Composed, error: unknown): void {
    this.#images[sessionId] = [...composed.images, ...this.images(sessionId)];
    this.#pastes[sessionId] = [...composed.pastes, ...(this.#pastes[sessionId] ?? [])];

    const failure = error as Partial<SendError> | null;
    this.#fail(
      sessionId,
      failure?.kind === 'attachment' && failure.error
        ? { kind: 'attachment', error: failure.error }
        : { kind: 'notSent' },
    );
  }

  #fail(id: string, problem: ComposerProblem): void {
    this.problem = problem;
    this.problemAt = id;
  }

  /** The text that mentions the files in a message to a session of the project. */
  mention(projectPath: string, paths: string[]): Promise<string> {
    return this.#bridge.mentionFiles(projectPath, paths);
  }

  /** Reads the templates from the core. */
  async loadTemplates(): Promise<void> {
    this.templates = await this.#bridge.listTemplates();
  }

  /** Keeps the text under the name. Returns why not, or `null` if it is kept. */
  addTemplate(name: string, text: string): Promise<TemplateError | null> {
    return this.#change(this.#bridge.addTemplate(name, text));
  }

  renameTemplate(name: string, newName: string): Promise<TemplateError | null> {
    return this.#change(this.#bridge.renameTemplate(name, newName));
  }

  removeTemplate(name: string): Promise<TemplateError | null> {
    return this.#change(this.#bridge.removeTemplate(name));
  }

  /** The core answers each change with the templates as they are now. */
  async #change(changed: Promise<Template[]>): Promise<TemplateError | null> {
    try {
      this.templates = await changed;
      return null;
    } catch (error) {
      return error as TemplateError;
    }
  }
}

/** The text with a template put in: alone, or after what is already written. */
export function withTemplate(draft: string, template: Template): string {
  if (draft.trim() === '') return template.text;

  return `${draft.trimEnd()}\n\n${template.text}`;
}

/** The text with `added` put in where the caret stands (or the marked text is). */
export function insertedAt(text: string, start: number, end: number, added: string): string {
  const before = text.slice(0, start);
  // A mention must not stick to the word before it.
  const gap = before === '' || /\s$/.test(before) || /^\s/.test(added) ? '' : ' ';

  return before + gap + added + text.slice(end);
}

/** Makes the placeholders of pasted texts, with the numbers written for the locale. */
export function pasteLabel(t: Translate, locale: Locale): Describe {
  const count = new Intl.NumberFormat(locale);

  return (number, lines, characters) =>
    t('console.paste.placeholder', {
      number: `${number}`,
      lines: count.format(lines),
      characters: count.format(characters),
    });
}

const BYTES_PER_MEGABYTE = 1_000_000;

/** The wording for an image that cannot go along, or a message that did not go out. */
export function problemText(t: Translate, locale: Locale, problem: ComposerProblem): string {
  if (problem.kind === 'notSent') return t('console.attachment.not_sent');

  const error = problem.error;
  switch (error.kind) {
    case 'notAnImage':
      return t('console.attachment.not_an_image');
    case 'tooLarge':
      return t('console.attachment.too_large', {
        megabytes: new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(
          error.mostBytes / BYTES_PER_MEGABYTE,
        ),
      });
    case 'tooMany':
      return t('console.attachment.too_many', { most: `${error.most}` });
    case 'broken':
      return t('console.attachment.broken');
  }
}

/** The wording for a template that could not be kept, renamed or removed. */
export function templateErrorText(t: Translate, error: TemplateError): string {
  switch (error.kind) {
    case 'blankName':
      return t('console.templates.error.blank_name');
    case 'nameTooLong':
      return t('console.templates.error.name_too_long', { most: `${error.most}` });
    case 'blankText':
      return t('console.templates.error.blank_text');
    case 'nameTaken':
      return t('console.templates.error.name_taken');
    // The UI only offers templates that are listed.
    case 'unknown':
    case 'storage':
      return t('console.templates.error.storage');
  }
}
