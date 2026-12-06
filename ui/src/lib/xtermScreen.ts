// The real terminal screen: xterm.js, in the colours of the theme's editor.

import { FitAddon } from '@xterm/addon-fit';
import { Terminal } from '@xterm/xterm';
import '@xterm/xterm/css/xterm.css';
import type { CreateTerminalScreen } from './terminals.svelte';

function color(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(`--color-${name}`).trim();
}

export const createXtermScreen: CreateTerminalScreen = (onInput) => {
  const element = document.createElement('div');
  element.style.width = '100%';
  element.style.height = '100%';

  const terminal = new Terminal({
    fontFamily: getComputedStyle(document.documentElement).getPropertyValue('--font-code'),
    fontSize: 13,
    cursorBlink: true,
    scrollback: 5000,
    theme: {
      background: color('editor-background'),
      foreground: color('editor-text'),
      cursor: color('brand-secondary-end'),
      selectionBackground: color('surface-line-strong'),
      red: color('editor-variable'),
      green: color('editor-string'),
      yellow: color('editor-type'),
      blue: color('editor-function'),
      magenta: color('editor-keyword'),
      cyan: color('brand-secondary-end'),
      brightBlack: color('editor-comment'),
    },
  });
  const fit = new FitAddon();
  terminal.loadAddon(fit);
  terminal.onData(onInput);

  let opened = false;

  return {
    element,
    write: (bytes) => terminal.write(bytes),
    fit: () => {
      // xterm.js can only be drawn into an element that is in the page.
      if (!element.isConnected) return { rows: 0, columns: 0 };
      if (!opened) {
        terminal.open(element);
        opened = true;
      }
      fit.fit();
      return { rows: terminal.rows, columns: terminal.cols };
    },
    focus: () => terminal.focus(),
    dispose: () => terminal.dispose(),
  };
};
