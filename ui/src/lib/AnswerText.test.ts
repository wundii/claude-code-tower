import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import AnswerText from './AnswerText.svelte';
import { createExampleBridge } from './bridge';
import { createTranslate } from './i18n';
import { setLinkOpener, watchLinkKey } from './links';

const shell = await createExampleBridge().loadAppShell();
const t = createTranslate(shell.texts);

function show(text: string, streaming = false) {
  render(AnswerText, { props: { text, t, streaming } });
}

describe('AnswerText', () => {
  it('draws headings, bold text and inline code', () => {
    show('## Befehle\n\nNimm **immer** `make dev`.');

    expect(screen.getByRole('heading', { level: 2 }).textContent?.trim()).toBe('Befehle');
    expect(document.querySelector('strong')?.textContent).toBe('immer');
    expect(document.querySelector('p code')?.textContent).toBe('make dev');
  });

  it('draws lists, also nested and numbered from where they start', () => {
    show('3. drei\n   - innen\n4. vier');

    expect(document.querySelector('ol')?.getAttribute('start')).toBe('3');
    expect(document.querySelectorAll('ol > li')).toHaveLength(2);
    expect(document.querySelector('ol ul li')?.textContent?.trim()).toBe('innen');
  });

  it('draws a task list with what is done', () => {
    show('- [x] fertig\n- [ ] offen');

    const boxes = screen.getAllByRole<HTMLInputElement>('checkbox');
    expect(boxes.map((box) => box.checked)).toEqual([true, false]);
  });

  it('draws a table with formatted cells and aligned columns', () => {
    show('Die Befehle:\n\n| Befehl | Zweck |\n|:--|--:|\n| `make dev` | Starten |');

    expect(screen.getByText('Die Befehle:')).toBeTruthy();
    expect(screen.getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual([
      'Befehl',
      'Zweck',
    ]);
    expect(document.querySelector('td code')?.textContent).toBe('make dev');
    expect(screen.getAllByRole('cell')[1]!.style.textAlign).toBe('right');
  });

  it('draws a code block as coloured code under the name of its language', () => {
    show('So:\n\n```rust\nfn main() {}\n```');

    expect(screen.getByText('rust')).toBeTruthy();
    expect(document.querySelector('pre code .hljs-keyword')?.textContent).toBe('fn');
    expect(document.querySelector('pre code')?.textContent).toBe('fn main() {}');
  });

  it('draws code of an unknown language and HTML in the text as plain text', () => {
    show('<b>fett?</b>\n\n```klingon\n<i>nuqneH</i>\n```');

    expect(screen.getByText('<b>fett?</b>')).toBeTruthy();
    expect(document.querySelector('pre code')?.textContent).toBe('<i>nuqneH</i>');
    expect(document.querySelector('.answer b, .answer i')).toBeNull();
  });

  it('draws a code block that is Markdown as a formatted document', () => {
    show('```md\n# Plan\n\n- **erstens**\n```');

    expect(screen.getByRole('heading', { level: 1 }).textContent?.trim()).toBe('Plan');
    expect(document.querySelector('li strong')?.textContent).toBe('erstens');
    expect(document.querySelector('pre')).toBeNull();
    expect(screen.getByLabelText(t('console.code.copy'))).toBeTruthy();
  });

  it('shows where a link leads without following it', () => {
    show('Siehe [die Doku](https://example.org/doku).');

    expect(screen.getByText('die Doku').closest('[title]')?.getAttribute('title')).toBe(
      'https://example.org/doku',
    );
    expect(document.querySelector('a')).toBeNull();
  });

  it('opens a link on a click with Ctrl, and not on a plain click', async () => {
    const opened: string[] = [];
    setLinkOpener((address) => opened.push(address));
    show('Siehe [die Doku](https://example.org/doku).');
    const link = screen.getByText('die Doku');

    await fireEvent.click(link);
    expect(opened).toEqual([]);

    await fireEvent.click(link, { ctrlKey: true });
    expect(opened).toEqual(['https://example.org/doku']);

    setLinkOpener(() => {});
  });

  it('marks the window while Ctrl is held, so that a link shows the hand', async () => {
    const root = document.documentElement;
    watchLinkKey(window, root);

    await fireEvent.keyDown(window, { key: 'Control', ctrlKey: true });
    expect(root.dataset.linkKey).toBe('');

    // Some web views still call Ctrl held in the event of its own release.
    await fireEvent.keyUp(window, { key: 'Control', ctrlKey: true });
    expect(root.dataset.linkKey).toBeUndefined();

    // Ctrl went down while another window had the keyboard: the pointer's move tells.
    await fireEvent.mouseMove(window, { ctrlKey: true });
    expect(root.dataset.linkKey).toBe('');

    await fireEvent(window, new Event('blur'));
    expect(root.dataset.linkKey).toBeUndefined();
  });

  it('shows the description of a picture in its place, without loading it', () => {
    show('![Das Fenster](https://example.org/fenster.png)');

    expect(screen.getByText('Das Fenster').getAttribute('title')).toBe(
      'https://example.org/fenster.png',
    );
    expect(document.querySelector('img')).toBeNull();
  });

  it('puts a caret behind the text of an answer that is still being written', () => {
    show('Ich sehe mir **das** an', true);

    expect(document.querySelector('p')?.textContent?.trim()).toBe('Ich sehe mir das an');
    expect(document.querySelector('.caret')).not.toBeNull();
  });

  it('has no caret once the answer is written', () => {
    show('Fertig.');

    expect(document.querySelector('.caret')).toBeNull();
  });

  it('copies the code of a block, not its colours', async () => {
    const writeText = vi.fn(async () => undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    show('```rust\nfn main() {}\n```');

    await fireEvent.click(screen.getByLabelText(t('console.code.copy')));

    expect(writeText).toHaveBeenCalledWith('fn main() {}');
    expect(await screen.findByLabelText(t('console.code.copied'))).toBeTruthy();
    vi.unstubAllGlobals();
  });

  it('offers to copy a block without a language too', () => {
    show('```\nmake dev\n```');

    expect(screen.getByLabelText(t('console.code.copy'))).toBeTruthy();
  });

  it('draws a diff like any other diff, with a button that copies it', () => {
    const { container } = render(AnswerText, {
      props: { text: '```diff\n-const a = 1;\n+const a = 2;\n```', t },
    });

    expect(container.querySelector('.line.removed .text')?.textContent).toBe('const a = 1;');
    expect([...container.querySelectorAll('mark')].map((mark) => mark.textContent)).toEqual([
      '1',
      '2',
    ]);
    expect(container.querySelector('.number')).toBeNull();
    expect(screen.getByRole('button', { name: t('console.code.copy') })).toBeTruthy();
  });
});
