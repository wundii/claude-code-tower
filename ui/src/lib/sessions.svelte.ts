// The sessions as the UI shows them: the list from the core, which one is selected, and the
// conversation of the selected one. Only that one conversation is kept, so many sessions cost
// the window little memory.

import type {
  SlashCommand,
  Bridge,
  ContextUsage,
  ConversationChange,
  Entry,
  FileView,
  PermissionMode,
  Session,
  SessionState,
  Step,
  ToolCall,
  ToolPicture,
} from './bridge';
import type { NewSessionChoice } from './newSession.svelte';
import { ComposerState, editOf, outgoing, type Composed } from './composer.svelte';
import { spaced } from './dictation.svelte';
import { KEEPS_NOTHING, type Kept } from './kept';

/** How long Claude Code has to say that stopped work ended, before Tower takes it off. */
export const TASK_STOP_GRACE_MS = 5000;

/** The name the unsent texts are kept under. */
const DRAFTS = 'drafts';

/** The unsent texts as they were kept. Anything else than texts by session id is dropped. */
function draftsFrom(kept: string | null): Record<string, string> {
  try {
    const drafts: unknown = JSON.parse(kept ?? '{}');
    if (typeof drafts !== 'object' || drafts === null) return {};

    return Object.fromEntries(
      Object.entries(drafts).filter(
        (entry): entry is [string, string] => typeof entry[1] === 'string',
      ),
    );
  } catch {
    return {};
  }
}

/** From how many entries on a conversation is long: drawing it takes a noticeable moment. */
export const LONG_CONVERSATION = 60;
/** How long the placeholders of a long conversation are in sight at least, in milliseconds. */
export const PLACEHOLDERS_SHOWN_MS = 300;

export class SessionsState {
  /** All sessions, in the order the core lists them. */
  list = $state<Session[]>([]);
  /** The id of the selected session, or `null` if none is selected. */
  selectedId = $state<string | null>(null);
  /** The conversation of the selected session. It is only ever replaced, never changed in
   *  place: it can be long and changes many times a second. */
  conversation = $state.raw<Entry[]>([]);
  /** The conversation of the selected session is still on its way from the core. */
  loadingConversation = $state(false);
  /** The id of the tool call that is shown in full instead of the conversation, or `null`. */
  toolCallId = $state<string | null>(null);
  /** The agent of a workflow whose steps are unfolded in the shown tool call, or `null`. */
  workflowAgent = $state<string | null>(null);
  /** The commands and skills the selected session takes after a slash. */
  commands = $state.raw<SlashCommand[]>([]);
  /** What the user wrote to each session and has not sent yet, by session id. */
  #drafts = $state<Record<string, string>>({});
  /** The changed text of the waiting message that is being edited, by session id. */
  #edits = $state<Record<string, string>>({});
  #kept: Kept;
  /** The session `/clear` began anew, while Tower asks for its name. */
  namingId = $state<string | null>(null);
  /** The session that just began: its console takes the keyboard into the message once. */
  begunId = $state<string | null>(null);
  /** The id of the session the user wants to close although Claude is working in it. */
  closingId = $state<string | null>(null);
  /** How many sessions are at work while the user wants to quit, or `null`. */
  quitRequest = $state<number | null>(null);

  /** What the field to write in has besides its text: images, pasted texts, templates. */
  readonly composer: ComposerState;

  /**
   * When the window first saw each piece of work beside a turn, in seconds since 1970, by
   * session and task id: its running time counts from there (spec 0033, HL3).
   */
  // Not reactive on purpose: it is written while the list is drawn.
  readonly #tasksSeen: Record<string, number> = {};

  readonly #bridge: Bridge;
  readonly #reportError: (error: unknown) => void;
  readonly #showGame: () => void;

  /**
   * `reportError` hears of answers that did not reach Claude Code, `showGame` is called when
   * the user asks for the game.
   */
  constructor(
    bridge: Bridge,
    reportError: (error: unknown) => void = () => {},
    kept: Kept = KEEPS_NOTHING,
    showGame: () => void = () => {},
  ) {
    this.#bridge = bridge;
    this.#reportError = reportError;
    this.#showGame = showGame;
    this.#kept = kept;
    this.#drafts = draftsFrom(kept.read(DRAFTS));
    this.composer = new ComposerState(bridge);

    bridge.onSessionChanged((session) => this.#takeSession(session));
    bridge.onConversationChanged((change) => this.#takeChange(change));
    bridge.onSessionClosed((id) => this.#forget(id));
    bridge.onSessionRenewed((formerId, session) => this.#renew(formerId, session));
    bridge.onQuitRequested((atWork) => (this.quitRequest = atWork));
  }

  /**
   * Keeps the unsent texts, so they are back after a restart. Empty ones are left out. A
   * large pasted text is kept in full in place of its placeholder: the pasted texts
   * themselves do not outlive a restart.
   */
  #keepDrafts(): void {
    const written = Object.fromEntries(
      Object.entries(this.#drafts)
        .filter(([, text]) => text !== '')
        .map(([id, text]) => [id, this.composer.expandedDraft(id, text)]),
    );
    this.#kept.write(DRAFTS, JSON.stringify(written));
  }

  /** The unsent text of the selected session. Every session keeps its own. */
  get draft(): string {
    return this.selectedId === null ? '' : (this.#drafts[this.selectedId] ?? '');
  }

  set draft(text: string) {
    if (this.selectedId === null) return;

    this.#drafts[this.selectedId] = text;
    this.#keepDrafts();
  }

  /** Puts a text behind the unsent text of a session, shown or not. */
  addToDraft(id: string, text: string): void {
    if (!this.list.some((session) => session.id === id)) return;

    const written = this.#drafts[id] ?? '';
    this.#drafts[id] = written + spaced(text, written, '');
    this.#keepDrafts();
  }

  /** The ids of the selected session's tool calls, in their order. */
  get toolCallIds(): string[] {
    return this.conversation.flatMap((entry) => (entry.kind === 'tool' ? [entry.id] : []));
  }

  /**
   * Shows a tool call in full, or the conversation again with `null`. For a call that started a
   * workflow, `agent` names the agent whose steps are unfolded.
   */
  showToolCall(id: string | null, agent: string | null = null): void {
    this.toolCallId = id;
    this.workflowAgent = agent;
  }

  /** Unfolds the steps of an agent of the shown workflow, or folds them if they are unfolded. */
  toggleWorkflowAgent(agent: string): void {
    this.workflowAgent = this.workflowAgent === agent ? null : agent;
  }

  /** What an agent of the workflow a tool call of the selected session started did. */
  async loadWorkflowSteps(toolId: string, agentId: string): Promise<Step[] | null> {
    if (this.selectedId === null) return null;

    return this.#bridge.loadWorkflowSteps(this.selectedId, toolId, agentId);
  }

  /** Goes to the tool call before (`-1`) or after (`1`) the one that is shown, if there is one. */
  stepToolCall(step: -1 | 1): void {
    const ids = this.toolCallIds;
    const next = ids[ids.indexOf(this.toolCallId ?? '') + step];
    if (this.toolCallId !== null && next !== undefined) this.showToolCall(next);
  }

  /**
   * What fills the context of the selected session (spec 0040). Rejects with a
   * `ContextError` if Claude Code cannot tell it.
   */
  async loadContext(): Promise<ContextUsage> {
    if (this.selectedId === null) throw { kind: 'unknownSession' };

    return this.#bridge.sessionContext(this.selectedId);
  }

  /** Everything about a tool call of the selected session, or `null` if it is not known. */
  async loadToolCall(id: string): Promise<ToolCall | null> {
    if (this.selectedId === null) return null;

    return this.#bridge.loadToolCall(this.selectedId, id);
  }

  /** The picture a tool call of the selected session read or wrote, or `null` without one. */
  async loadToolPicture(id: string): Promise<ToolPicture | null> {
    if (this.selectedId === null) return null;

    return this.#bridge.loadToolPicture(this.selectedId, id);
  }

  /** An image of a message of the selected session as a `data:` URL, or `null` without one. */
  async loadMessageImage(id: string): Promise<string | null> {
    if (this.selectedId === null) return null;

    return this.#bridge.loadMessageImage(this.selectedId, id);
  }

  /** What there is to know about a PDF of the conversation, by its whole path. */
  async loadPdfFacts(path: string): Promise<FileView> {
    return this.#bridge.loadFile(path, null);
  }

  /** What the PDF holds, as base64. `null` if it is gone. */
  async loadPdf(path: string): Promise<string | null> {
    return this.#bridge.loadPdf(path);
  }

  get selected(): Session | null {
    return this.list.find((session) => session.id === this.selectedId) ?? null;
  }

  /** Reads the sessions from the core. */
  async load(): Promise<void> {
    this.list = await this.#bridge.listSessions();
    for (const session of this.list) this.#seeTasks(session);

    // The window was drawn anew while a message was edited: what it holds is asked for again.
    for (const { id, edited, queued } of this.list) {
      const shown = edited ? queued[edited.index] : undefined;
      if (!edited || shown === undefined || this.#edits[id] !== undefined) continue;
      void this.#startEdit(id, edited.index, shown);
    }
  }

  /** The sessions of a project, in the order the core lists them: the pinned ones first. */
  ofProject(projectPath: string): Session[] {
    return this.list.filter((session) => session.projectPath === projectPath);
  }

  /**
   * Waits until the placeholders of a conversation have been in sight long enough and are
   * drawn. `since` is when the session was picked. Tests put in one of their own.
   */
  placeholdersShown: (since: number) => Promise<void> = async (since) => {
    const rest = PLACEHOLDERS_SHOWN_MS - (performance.now() - since);
    if (rest > 0) await new Promise((done) => setTimeout(done, rest));
    await new Promise((done) => requestAnimationFrame(() => done(undefined)));
  };

  /** Shows the session in the console. */
  async select(id: string): Promise<void> {
    this.selectedId = id;
    this.conversation = [];
    this.loadingConversation = true;
    this.toolCallId = null;
    this.commands = [];

    const since = performance.now();
    let conversation: Entry[] | null;
    try {
      conversation = await this.#bridge.loadConversation(id);
      // Drawing a long conversation holds the window still for a moment. The placeholders are
      // in sight first, so that moment does not show an empty conversation (spec 0003, LD1).
      if (this.selectedId === id && (conversation?.length ?? 0) > LONG_CONVERSATION) {
        await this.placeholdersShown(since);
      }
    } finally {
      // The user may have picked another session in the meantime.
      if (this.selectedId === id) this.loadingConversation = false;
    }

    if (this.selectedId === id) {
      this.conversation = conversation ?? [];
    }

    // The bar below the composer offers the models and efforts of the session at once.
    await this.loadCommands();
  }

  /** Shows no session any more. The session itself goes on as before. */
  deselect(): void {
    this.selectedId = null;
    this.conversation = [];
    this.loadingConversation = false;
    this.toolCallId = null;
    this.commands = [];
  }

  /**
   * Reads the commands of the selected session anew. A process names them when it starts, so
   * they can have changed since the session was selected.
   */
  async loadCommands(): Promise<void> {
    const id = this.selectedId;
    if (id === null) return;

    const commands = await this.#bridge.loadSlashCommands(id);
    if (this.selectedId === id) this.commands = commands;
  }

  /** Runs a command of Tower's own. It goes to no session. */
  async runTowerCommand(command: SlashCommand): Promise<void> {
    const outcome = await this.#bridge.runTowerCommand(command.name);
    if (outcome === 'showGame') this.#showGame();
  }

  /** Opens what the user picked in the "new session" dialog and shows it. */
  async open(choice: NewSessionChoice): Promise<void> {
    let session =
      choice.kind === 'fresh'
        ? await this.#bridge.startFreshSession(choice.project.path, choice.account, choice.model)
        : await this.#bridge.resumeSession(
            choice.project.path,
            choice.session.sessionId,
            choice.session.title,
            choice.account,
          );
    // The name typed in the dialog is the user's from the start, as if renamed at once.
    if (choice.kind === 'fresh' && choice.name) {
      session = await this.#bridge.renameSession(session.id, choice.name);
    }

    this.#takeSession(session);
    this.begunId = session.id;
    await this.select(session.id);
  }

  /**
   * Shows a session the search found: the one that is open in Tower, or else the earlier
   * session, taken up on the account it was found for.
   */
  async openFound(found: {
    projectPath: string;
    sessionId: string;
    title: string;
    account: string;
  }): Promise<void> {
    const isOpen = this.list.some((session) => session.id === found.sessionId);
    if (!isOpen) {
      this.#takeSession(
        await this.#bridge.resumeSession(
          found.projectPath,
          found.sessionId,
          found.title,
          found.account,
        ),
      );
    }

    await this.select(found.sessionId);
  }

  /** Sends a message to a session that need not be the shown one. Blank text is not sent. */
  async sendTo(sessionId: string, text: string): Promise<void> {
    if (text.trim() === '') return;

    await this.#bridge.sendMessage(sessionId, text);
  }

  /** Sends a message to the selected session. Blank text is not sent. */
  async send(text: string): Promise<void> {
    if (this.selectedId === null || text.trim() === '') return;

    await this.#bridge.sendMessage(this.selectedId, text);
  }

  /**
   * Sends what the composer put together to the selected session: a text with its images
   * and pasted texts. If it does not go out, all of it is back in the field, with the reason.
   */
  async sendComposed(composed: Composed): Promise<void> {
    const id = this.selectedId;
    if (id === null) return;
    if (composed.images.length === 0 && composed.shown === null) return this.send(composed.text);

    try {
      await this.#bridge.sendComposedMessage(id, outgoing(composed));
    } catch (error) {
      this.composer.putBack(id, composed, error);
      // What the user wrote since then stays; the text that did not go out stands before it.
      const written = this.#drafts[id] ?? '';
      const back = composed.shown ?? composed.text;
      this.#drafts[id] = [back, written].filter((part) => part !== '').join('\n');
      this.#keepDrafts();
    }
  }

  /** Stops the turn the selected session is working on. */
  async stopTurn(): Promise<void> {
    if (this.selectedId === null) return;

    try {
      await this.#bridge.stopTurn(this.selectedId);
    } catch (error) {
      this.#reportError(error);
    }
  }

  /** Takes back a message of the selected session that waits for the end of the turn. */
  async withdrawQueued(index: number, shown: string): Promise<void> {
    if (this.selectedId === null) return;

    try {
      await this.#bridge.withdrawQueued(this.selectedId, index, shown);
    } catch (error) {
      this.#reportError(error);
    }
  }

  /**
   * Puts a message of the selected session that waits to the place `to`, counted in the line
   * without it.
   */
  async moveQueued(index: number, shown: string, to: number): Promise<void> {
    if (this.selectedId === null) return;

    try {
      await this.#bridge.moveQueued(this.selectedId, index, shown, to);
    } catch (error) {
      this.#reportError(error);
    }
  }

  /**
   * The place of the waiting message of the selected session that is being edited, or `null`.
   * Only once all of it is here: what is missing would be lost when it is saved.
   */
  get editedIndex(): number | null {
    const id = this.selectedId;
    if (id === null || this.#edits[id] === undefined) return null;

    return this.selected?.edited?.index ?? null;
  }

  /** The text of that message, with placeholders for large texts. */
  get editedText(): string {
    return (this.selectedId === null ? undefined : this.#edits[this.selectedId]) ?? '';
  }

  set editedText(text: string) {
    if (this.selectedId !== null) this.#edits[this.selectedId] = text;
  }

  /** Holds back a waiting message of the selected session so the user can edit it. */
  async editQueued(index: number, shown: string): Promise<void> {
    if (this.selectedId !== null) await this.#startEdit(this.selectedId, index, shown);
  }

  async #startEdit(id: string, index: number, shown: string): Promise<void> {
    delete this.#edits[id];
    try {
      const message = await this.#bridge.editQueued(id, index, shown);
      if (message !== null) this.#edits[id] = this.composer.takeIn(editOf(id), message);
    } catch (error) {
      this.#reportError(error);
    }
  }

  /**
   * The message that is being edited waits on as the user made it. If the core does not take
   * it, all of it is back in the field, with the reason.
   */
  async saveQueued(): Promise<void> {
    const id = this.selectedId;
    if (id === null) return;

    const composed = this.composer.compose(editOf(id), this.editedText);
    try {
      await this.#bridge.saveQueued(id, outgoing(composed));
      delete this.#edits[id];
    } catch (error) {
      this.composer.putBack(editOf(id), composed, error);
    }
  }

  /** The message that is being edited waits on as it was. */
  async leaveQueued(): Promise<void> {
    const id = this.selectedId;
    if (id === null) return;

    try {
      await this.#bridge.leaveQueued(id);
      delete this.#edits[id];
      this.composer.clear(editOf(id));
    } catch (error) {
      this.#reportError(error);
    }
  }

  /**
   * Stops one subagent or shell of the selected session. Its turn goes on. Does Claude Code
   * not say in time that the work ended, it no longer knows it: then the work is taken off.
   */
  async stopTask(taskId: string): Promise<void> {
    const sessionId = this.selectedId;
    if (sessionId === null) return;

    try {
      await this.#bridge.stopTask(sessionId, taskId);
    } catch (error) {
      this.#reportError(error);
      return;
    }
    setTimeout(() => void this.#forgetTaskIfShown(sessionId, taskId), TASK_STOP_GRACE_MS);
  }

  async #forgetTaskIfShown(sessionId: string, taskId: string): Promise<void> {
    const session = this.list.find((candidate) => candidate.id === sessionId);
    const shown =
      session?.background.some((task) => task.id === taskId) ||
      (this.selectedId === sessionId &&
        this.conversation.some((entry) => entry.kind === 'tool' && entry.task === taskId));
    if (!shown) return;

    try {
      await this.#bridge.forgetTask(sessionId, taskId);
    } catch (error) {
      this.#reportError(error);
    }
  }

  /** Changes how much the selected session does without asking. */
  async setPermissionMode(mode: PermissionMode): Promise<void> {
    if (this.selectedId === null) return;

    try {
      this.#takeSession(await this.#bridge.setPermissionMode(this.selectedId, mode));
    } catch (error) {
      this.#reportError(error);
    }
  }

  /** Changes the selected session to the permission mode that follows its own. */
  async nextPermissionMode(): Promise<void> {
    if (this.selectedId === null) return;

    try {
      this.#takeSession(await this.#bridge.nextPermissionMode(this.selectedId));
    } catch (error) {
      this.#reportError(error);
    }
  }

  /** Answers a request for a permission of the selected session. */
  async decidePermission(requestId: string, allow: boolean): Promise<void> {
    if (this.selectedId === null) return;

    try {
      await this.#bridge.decidePermission(this.selectedId, requestId, allow);
    } catch (error) {
      this.#reportError(error);
    }
  }

  /**
   * Answers Claude's questions: per question what the user picked, in their order. Says
   * whether Claude Code took the answer.
   */
  async answerQuestions(requestId: string, picked: string[][]): Promise<boolean> {
    if (this.selectedId === null) return false;

    try {
      await this.#bridge.answerQuestions(this.selectedId, requestId, picked);
      return true;
    } catch (error) {
      this.#reportError(error);
      return false;
    }
  }

  /** Gives the session the name the user typed. The core says how it is called from now on. */
  async rename(id: string, name: string): Promise<void> {
    try {
      await this.#bridge.renameSession(id, name);
    } catch (error) {
      this.#reportError(error);
    }
  }

  /**
   * Pins the session or takes the pin away. The core says where it stands from now on, so
   * the list is read anew.
   */
  async pin(id: string, pinned: boolean): Promise<void> {
    try {
      await this.#bridge.pinSession(id, pinned);
      await this.load();
    } catch (error) {
      this.#reportError(error);
    }
  }

  /** Mutes the session, so it does not ask for attention, or lets it ask again. */
  async mute(id: string, muted: boolean): Promise<void> {
    try {
      await this.#bridge.muteSession(id, muted);
    } catch (error) {
      this.#reportError(error);
    }
  }

  /** How many sessions in this state ask for attention. A muted session does not. */
  asking(state: SessionState): number {
    return this.list.filter((session) => session.state === state && !session.muted).length;
  }

  /** Closes the session. If Claude is working in it, the user is asked first. */
  async close(id: string): Promise<void> {
    try {
      await this.#bridge.closeSession(id, false);
    } catch (error) {
      if ((error as { kind?: string }).kind === 'atWork') {
        this.closingId = id;
      } else {
        this.#reportError(error);
      }
    }
  }

  /** The user confirmed closing the session Claude is working in. */
  async confirmClose(): Promise<void> {
    const id = this.closingId;
    this.closingId = null;
    if (id === null) return;

    try {
      await this.#bridge.closeSession(id, true);
    } catch (error) {
      this.#reportError(error);
    }
  }

  cancelClose(): void {
    this.closingId = null;
  }

  /** The user confirmed quitting although sessions are at work. */
  async confirmQuit(): Promise<void> {
    this.quitRequest = null;
    await this.#bridge.quit();
  }

  cancelQuit(): void {
    this.quitRequest = null;
  }

  #forget(id: string): void {
    this.list = this.list.filter((session) => session.id !== id);
    delete this.#drafts[id];
    delete this.#edits[id];
    this.#keepDrafts();

    if (this.selectedId === id) {
      this.selectedId = null;
      this.conversation = [];
    }
  }

  /** The session goes on under a new id (`/clear`): in its place, with its unsent text. */
  #renew(formerId: string, session: Session): void {
    this.list = this.list.map((candidate) => (candidate.id === formerId ? session : candidate));

    const draft = this.#drafts[formerId];
    delete this.#drafts[formerId];
    if (draft !== undefined) this.#drafts[session.id] = draft;
    const edit = this.#edits[formerId];
    delete this.#edits[formerId];
    if (edit !== undefined) this.#edits[session.id] = edit;
    this.composer.renew(formerId, session.id);
    this.#keepDrafts();

    if (this.selectedId === formerId) {
      this.selectedId = session.id;
      this.conversation = [];
      this.toolCallId = null;
      this.namingId = session.id;
    }
  }

  /** Gives the session that `/clear` began anew the name the user typed. */
  async nameCleared(name: string): Promise<void> {
    const id = this.namingId;
    this.skipNaming();
    if (id !== null) await this.rename(id, name);
  }

  /** The question for the name is over: the user goes on with the message. */
  skipNaming(): void {
    this.begunId = this.namingId;
    this.namingId = null;
  }

  #takeSession(session: Session): void {
    this.#seeTasks(session);
    const known = this.list.some((candidate) => candidate.id === session.id);

    this.list = known
      ? this.list.map((candidate) => (candidate.id === session.id ? session : candidate))
      : [...this.list, session];
  }

  #seeTasks(session: Session): void {
    for (const task of session.background) this.taskSince(session.id, task.id);
  }

  /** Since when the window knows a piece of work of a session, in seconds since 1970. */
  taskSince(sessionId: string, taskId: string): number {
    const key = `${sessionId}\n${taskId}`;
    this.#tasksSeen[key] ??= Date.now() / 1000;

    return this.#tasksSeen[key];
  }

  #takeChange(change: ConversationChange): void {
    if (change.sessionId !== this.selectedId) return;

    this.conversation = [...this.conversation.slice(0, change.from), ...change.entries];
  }
}
