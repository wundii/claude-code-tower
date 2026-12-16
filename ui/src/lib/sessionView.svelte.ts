// Which view of the shown session stands on the right: its conversation, its timeline, its
// files, its commands, its sources or its favorites (spec 0019, R1 to R4). A thing of the display, and not kept: each
// session starts with its conversation.
import type { SessionsState } from './sessions.svelte';

export const SESSION_VIEWS = [
  'conversation',
  'files',
  'commands',
  'sources',
  'timeline',
  'favorites',
] as const;
export type SessionView = (typeof SESSION_VIEWS)[number];

export class SessionViewState {
  #chosen = $state<SessionView>('conversation');
  /** The session the choice was made for. Another session starts with its conversation. */
  #chosenFor = $state<string | null>(null);
  /** How long the conversation was when it was last on screen, and of which session. */
  #seenLength = $state(0);
  #seenFor = $state<string | null>(null);
  readonly #sessions: SessionsState;

  constructor(sessions: SessionsState) {
    this.#sessions = sessions;

    // The state lives as long as the app, so the effect is never taken down.
    $effect.root(() => {
      $effect(() => {
        if (this.view !== 'conversation') return;

        this.#seenLength = sessions.conversation.length;
        this.#seenFor = sessions.selectedId;
      });
    });
  }

  /** Something came into the conversation since another view took its place (R8). */
  get conversationHasNews(): boolean {
    return (
      this.view !== 'conversation' &&
      this.#seenFor === this.#sessions.selectedId &&
      this.#sessions.conversation.length > this.#seenLength
    );
  }

  /**
   * The view that is shown. A tool call that is shown in full is the view of the commands,
   * from wherever it was opened; once it is left, the conversation is back.
   */
  get view(): SessionView {
    if (this.#sessions.toolCallId !== null) return 'commands';
    if (this.#chosenFor !== this.#sessions.selectedId) return 'conversation';
    if (this.#chosen === 'commands' && this.#sessions.toolCallIds.length > 0) return 'conversation';

    return this.#chosen;
  }

  /** Shows a view of the selected session. The commands open at the newest call. */
  show(view: SessionView): void {
    this.#chosen = view;
    this.#chosenFor = this.#sessions.selectedId;
    this.#sessions.showToolCall(
      view === 'commands'
        ? (this.#sessions.toolCallId ?? this.#sessions.toolCallIds.at(-1) ?? null)
        : null,
    );
  }
}
