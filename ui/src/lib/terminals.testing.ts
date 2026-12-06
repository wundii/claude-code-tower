// A terminal screen that only remembers what was done with it, for tests.

import type { CreateTerminalScreen, TerminalScreen } from './terminals.svelte';

export interface FakeScreen extends TerminalScreen {
  /** All that was written to the screen, as text. */
  text: string;
  disposed: boolean;
  /** Acts as if the user typed this. */
  type(input: string): void;
}

/** Makes fake screens and keeps them, the newest last. */
export function fakeScreens(size = { rows: 24, columns: 80 }): {
  create: CreateTerminalScreen;
  made: FakeScreen[];
} {
  const made: FakeScreen[] = [];

  const create: CreateTerminalScreen = (onInput) => {
    const element = document.createElement('div');
    element.dataset.testid = 'terminal-screen';
    const screen: FakeScreen = {
      element,
      text: '',
      disposed: false,
      write(bytes) {
        screen.text += new TextDecoder().decode(bytes);
        element.textContent = screen.text;
      },
      fit: () => size,
      focus: () => {},
      dispose() {
        screen.disposed = true;
      },
      type: onInput,
    };
    made.push(screen);
    return screen;
  };

  return { create, made };
}
