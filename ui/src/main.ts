// The first thing the window runs. It is small on purpose: it brings the colours, the texts and
// the board of the start, so something stands in the window at once. The window itself with
// all its code (app.ts) is loaded behind the board.

import { mount, unmount } from 'svelte';
import { createBridge, insideTauri } from './lib/bridge';
import { createTranslate } from './lib/i18n';
import { showsIntro, StartState } from './lib/start.svelte';
import StartBoard from './lib/StartBoard.svelte';
import { applyTheme } from './lib/theme';
import '@fontsource/fira-sans/400.css';
import '@fontsource/fira-sans/500.css';
import '@fontsource/fira-sans/600.css';
import '@fontsource/fira-sans/700.css';
import '@fontsource/fira-sans/800-italic.css';
import '@fontsource/fira-code/400.css';
import '@fontsource/fira-code/500.css';
import '@fontsource/fira-code/600.css';
import './styles/tokens.css';
import './styles/global.css';

const target = document.getElementById('app');
if (!target) throw new Error('#app is missing in index.html');

const bridge = createBridge();

// Texts and colours come from the core. Nothing is drawn before they are here, so the window
// never shows unstyled or untranslated.
const shell = await bridge.loadAppShell();
applyTheme(document.documentElement, shell.theme);
document.documentElement.lang = shell.locale;
const t = createTranslate(shell.texts);

// While the rest is loaded and read, a departure board stands in the window and says how far
// it is.
const start = showsIntro({
  insideTauri: insideTauri(),
  search: window.location.search,
  lessMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
})
  ? new StartState()
  : null;
const board = start && mount(StartBoard, { target: document.body, props: { t, start } });

const { startApp } = await import('./app');
const app = await startApp({ target, bridge, shell, t, start });

// The window is complete behind the board: the board may go.
if (start && board) void start.finish().then(() => unmount(board));

export default app;
