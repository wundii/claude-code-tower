// The answers the user kept as favorites (spec 0023): the list as the core has it, the dialog
// with those of all sessions, and the way back to the place in the conversation.
import type { Bridge, Favorite, FavoriteError } from './bridge';
import type { Translate } from './i18n';
import type { SessionView } from './sessionView.svelte';

/** What showing a favorite in its conversation needs of the rest of the UI. */
export type ShowsFavorite = {
  projects: { select(path: string): void };
  sessions: {
    openFound(found: {
      projectPath: string;
      sessionId: string;
      title: string;
      account: string;
    }): Promise<void>;
  };
  views: { show(view: SessionView): void };
  /** The name of a session that had none when the answer was kept. */
  untitled: string;
};

/** The same answer as the core sees it: blanks around the text make no difference. */
function keyOf(sessionId: string, text: string): string {
  return `${sessionId}\n${text.trim()}`;
}

export function isSameFavorite(one: Favorite, other: Favorite): boolean {
  return keyOf(one.sessionId, one.text) === keyOf(other.sessionId, other.text);
}

export class FavoritesState {
  /** All favorites: the pinned ones first, then the one kept last. */
  list = $state.raw<Favorite[]>([]);
  /** The dialog with the favorites of all sessions is open. */
  shown = $state(false);
  /** The favorite the user is asked about before it is removed. */
  asking = $state.raw<Favorite | null>(null);
  /** The answer the conversation is to go to, until it has done so. */
  wanted = $state.raw<{ sessionId: string; text: string } | null>(null);

  readonly #bridge: Bridge;
  readonly #shows: ShowsFavorite;
  readonly #onError: (error: unknown) => void;

  constructor(bridge: Bridge, shows: ShowsFavorite, onError: (error: unknown) => void = () => {}) {
    this.#bridge = bridge;
    this.#shows = shows;
    this.#onError = onError;
  }

  async load(): Promise<void> {
    this.list = await this.#bridge.listFavorites();
  }

  open(): void {
    this.shown = true;
  }

  close(): void {
    this.shown = false;
  }

  ofSession(sessionId: string): Favorite[] {
    return this.list.filter((favorite) => favorite.sessionId === sessionId);
  }

  has(sessionId: string, text: string): boolean {
    const wanted = keyOf(sessionId, text);

    return this.list.some((favorite) => keyOf(favorite.sessionId, favorite.text) === wanted);
  }

  /** Keeps an answer, or lets go of it if it is kept. */
  async toggle(sessionId: string, text: string): Promise<void> {
    await this.#change(
      this.has(sessionId, text)
        ? this.#bridge.removeFavorite(sessionId, text)
        : this.#bridge.addFavorite(sessionId, text),
    );
  }

  /** Pins a favorite, so it stands above the others, or no longer. */
  async pin(favorite: Favorite, pinned: boolean): Promise<void> {
    await this.#change(this.#bridge.pinFavorite(favorite.sessionId, favorite.text, pinned));
  }

  /** In the list the copy may be all that is left of an answer, so the user is asked first. */
  askRemove(favorite: Favorite): void {
    this.asking = favorite;
  }

  cancelRemove(): void {
    this.asking = null;
  }

  async confirmRemove(): Promise<void> {
    const favorite = this.asking;
    this.asking = null;
    if (favorite === null) return;

    await this.#change(this.#bridge.removeFavorite(favorite.sessionId, favorite.text));
  }

  /** Shows the conversation at the answer. A session that is not open is taken up again. */
  async show(favorite: Favorite): Promise<void> {
    const { projectPath, sessionId, title, account, text } = favorite;
    const { projects, sessions, views, untitled } = this.#shows;

    try {
      await this.#bridge.checkFavorite(projectPath, account, sessionId);
      projects.select(projectPath);
      await sessions.openFound({ projectPath, sessionId, title: title ?? untitled, account });
    } catch (error) {
      this.#onError(error);
      return;
    }

    this.close();
    views.show('conversation');
    this.wanted = { sessionId, text };
  }

  /** The place of the wanted answer in the conversation, or -1 if it is not there. */
  placeIn(conversation: readonly { kind: string; text?: string }[]): number {
    const wanted = this.wanted?.text.trim();

    return conversation.findIndex(
      (entry) => entry.kind === 'assistant' && entry.text?.trim() === wanted,
    );
  }

  async #change(changed: Promise<Favorite[]>): Promise<void> {
    try {
      this.list = await changed;
    } catch (error) {
      this.#onError(error);
    }
  }
}

/** The first line of an answer without the signs of Markdown, to tell it by in a list. */
export function firstLine(text: string): string {
  for (const line of text.split('\n')) {
    const plain = line
      .replace(/^[\s>]*(#{1,6}\s+|[-*+]\s+|\d+\.\s+)?/, '')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/\*\*|__|`/g, '')
      .trim();
    if (/[\p{L}\p{N}]/u.test(plain)) return plain;
  }

  return text.trim();
}

/** Whether the favorite holds the text, in the answer or in the name of its session. */
export function holds(favorite: Favorite, query: string): boolean {
  const wanted = query.trim().toLowerCase();

  return [favorite.text, favorite.title ?? '', favorite.projectPath].some((part) =>
    part.toLowerCase().includes(wanted),
  );
}

export function favoriteErrorText(t: Translate, error: unknown): string {
  switch ((error as FavoriteError | null)?.kind) {
    case 'projectGone':
      return t('favorites.error.project_gone');
    case 'conversationGone':
      return t('favorites.error.conversation_gone');
    case 'runningOutside':
      return t('favorites.error.running_outside');
    case 'storage':
      return t('favorites.error.storage');
    default:
      return t('console.request.error');
  }
}
