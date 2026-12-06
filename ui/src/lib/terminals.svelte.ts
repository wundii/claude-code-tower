// The real terminals of sessions: one screen per session that is handed to a terminal. The
// core runs the program; this keeps the screens and passes keys and output along.

import type { Bridge } from './bridge';

/** How large a terminal is before its screen is shown and measured. */
const FIRST_SIZE = { rows: 30, columns: 100 };

/** A terminal's screen: draws what the program writes and reports what the user types. */
export interface TerminalScreen {
  /** The element that shows the screen. It can be moved in the page. */
  readonly element: HTMLElement;
  write(bytes: Uint8Array): void;
  /** Makes the screen as large as its element allows and says how many characters fit. */
  fit(): { rows: number; columns: number };
  focus(): void;
  dispose(): void;
}

/** Makes a screen. `onInput` gets what the user types, as the program is to read it. */
export type CreateTerminalScreen = (onInput: (input: string) => void) => TerminalScreen;

type TerminalBridge = Pick<
  Bridge,
  | 'openTerminal'
  | 'writeTerminal'
  | 'resizeTerminal'
  | 'closeTerminal'
  | 'onTerminalOutput'
  | 'onSessionChanged'
  | 'onSessionClosed'
>;

export class TerminalsState {
  #bridge: TerminalBridge;
  #createScreen: CreateTerminalScreen;
  #reportError: (error: unknown) => void;
  // Nothing is drawn from this map: a view asks for its screen when it is shown.
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  #screens = new Map<string, TerminalScreen>();

  constructor(
    bridge: TerminalBridge,
    createScreen: CreateTerminalScreen,
    reportError: (error: unknown) => void = () => {},
  ) {
    this.#bridge = bridge;
    this.#createScreen = createScreen;
    this.#reportError = reportError;

    bridge.onTerminalOutput((sessionId, bytes) => this.screenOf(sessionId).write(bytes));
    // A session that is back from its terminal needs its screen no more.
    bridge.onSessionChanged((session) => {
      if (session.state !== 'inTerminal') this.#forget(session.id);
    });
    bridge.onSessionClosed((sessionId) => this.#forget(sessionId));
  }

  /** The screen of the session's terminal. It is made when it is first needed. */
  screenOf(sessionId: string): TerminalScreen {
    let screen = this.#screens.get(sessionId);
    if (!screen) {
      screen = this.#createScreen((input) => {
        void this.#bridge.writeTerminal(sessionId, input).catch(() => {});
      });
      this.#screens.set(sessionId, screen);
    }

    return screen;
  }

  /** Hands the session to a real terminal, where Claude Code runs `command` first. */
  async open(sessionId: string, command: string | null = null): Promise<void> {
    try {
      await this.#bridge.openTerminal(sessionId, command, FIRST_SIZE.rows, FIRST_SIZE.columns);
    } catch (error) {
      this.#reportError(error);
    }
  }

  /** Tells the program the size of the session's screen as it is shown now. */
  fit(sessionId: string): void {
    const { rows, columns } = this.screenOf(sessionId).fit();
    if (rows > 0 && columns > 0) {
      void this.#bridge.resizeTerminal(sessionId, rows, columns).catch(() => {});
    }
  }

  /** Takes the session back from its terminal. */
  async close(sessionId: string): Promise<void> {
    try {
      await this.#bridge.closeTerminal(sessionId);
    } catch (error) {
      this.#reportError(error);
    }
  }

  #forget(sessionId: string): void {
    this.#screens.get(sessionId)?.dispose();
    this.#screens.delete(sessionId);
  }
}
