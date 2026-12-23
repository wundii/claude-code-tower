// Draws Markdown into an element CodeMirror made: what a language server says about a name. It
// looks like an answer of Claude, because it is drawn by the same component.

import { mount, unmount } from 'svelte';
import AnswerText from '../AnswerText.svelte';
import type { Translate } from '../i18n';

export function drawMarkdown(t: Translate, target: HTMLElement, text: string): () => void {
  const drawn = mount(AnswerText, { target, props: { text, t } });

  return () => void unmount(drawn);
}
