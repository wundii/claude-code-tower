import { render } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import { createExampleBridge } from './bridge';
import DiffView from './DiffView.svelte';
import { createTranslate } from './i18n';

const t = createTranslate((await createExampleBridge().loadAppShell()).texts);

describe('DiffView', () => {
  it('draws a row per line with its numbers and leaves out the header of Git', () => {
    const { container } = render(DiffView, {
      props: { diff: '--- a/x\n+++ b/x\n@@ -3,2 +3,2 @@ fn main()\n same\n-old\n+new\n', t },
    });

    expect(container.textContent).not.toContain('--- a/x');
    expect(container.querySelector('.section')?.textContent).toContain(
      t('diff.lines', { from: '3', to: '4' }),
    );
    expect(container.querySelector('.section')?.textContent).toContain('fn main()');
    const removed = container.querySelector('.line.removed');
    expect(removed?.querySelector('.text')?.textContent).toBe('old');
    expect([...removed!.querySelectorAll('.number')].map((n) => n.textContent)).toEqual(['4', '']);
    const added = container.querySelector('.line.added');
    expect([...added!.querySelectorAll('.number')].map((n) => n.textContent)).toEqual(['', '4']);
  });

  it('puts the old and the new state side by side', () => {
    const { container } = render(DiffView, {
      props: { diff: '@@ -3,3 +3,2 @@\n same\n-old\n-more\n+new\n', split: true, t },
    });

    const pairs = [...container.querySelectorAll('.pair')].map((pair) =>
      [...pair.querySelectorAll('.line')].map((line) => line.textContent?.replace(/\s+/g, '')),
    );
    expect(pairs).toEqual([
      ['3same', '3same'],
      ['4−old', '4+new'],
      ['5−more', ''],
    ]);
  });

  it('lets what changed within a line stand out, below each other and side by side', () => {
    const diff = '@@ -1,1 +1,2 @@\n-let a = 1;\n+// neu\n+let a = 2;\n';
    for (const split of [false, true]) {
      const { container, unmount } = render(DiffView, {
        props: { diff, language: 'rust', split, t },
      });

      const marks = [...container.querySelectorAll('mark')].map((mark) => mark.textContent);
      expect(marks).toEqual(['1', '2']);
      unmount();
    }
  });

  it('puts a line beside the one it became, also behind new lines', () => {
    const { container } = render(DiffView, {
      props: { diff: '@@ -1,1 +1,2 @@\n-let a = 1;\n+// neu\n+let a = 2;\n', split: true, t },
    });

    const pairs = [...container.querySelectorAll('.pair')].map((pair) =>
      [...pair.querySelectorAll('.line')].map((line) => line.querySelector('.text')?.textContent),
    );
    expect(pairs).toEqual([
      [undefined, '// neu'],
      ['let a = 1;', 'let a = 2;'],
    ]);
  });

  it('names a new file with its number of lines instead of its first line', () => {
    const { container } = render(DiffView, {
      props: { diff: '--- /dev/null\n+++ b/neu.md\n@@ -0,0 +1,15 @@\n+eins\n', t },
    });

    expect(container.querySelector('.place')?.textContent).toBe(
      t('diff.new_file', { count: '15' }),
    );
  });

  it('colours each line by the language of the file', () => {
    const { container } = render(DiffView, {
      props: { diff: '@@ -1,1 +1,1 @@\n-let a = 1;\n+let b = 2;\n', language: 'rust', t },
    });

    const added = container.querySelector('.line.added .text');
    expect(added?.textContent).toBe('let b = 2;');
    expect(added?.querySelector('.hljs-keyword')?.textContent).toBe('let');
    expect(container.querySelector('.diff')?.classList).toContain('rust');
  });

  it('draws only the first lines on request', () => {
    const { container } = render(DiffView, {
      props: { diff: '@@ -1,1 +1,3 @@\n eins\n+zwei\n+drei\n@@ -9,1 +11,1 @@\n-x\n', most: 2, t },
    });

    const texts = [...container.querySelectorAll('.text')].map((text) => text.textContent);
    expect(texts).toEqual(['eins', 'zwei']);
    expect(container.querySelectorAll('.section')).toHaveLength(1);
  });

  it('leaves the lines plain for a language it does not know', () => {
    const { container } = render(DiffView, {
      props: { diff: '@@ -1,1 +1,1 @@\n-<b>alt</b>\n+neu\n', language: 'cobol', t },
    });

    expect(container.querySelector('.line.removed .text')?.innerHTML).toBe(
      '&lt;b&gt;alt&lt;/b&gt;',
    );
  });

  it('shows the text as it is when it cannot be taken apart', () => {
    const { container } = render(DiffView, {
      props: { diff: 'Binary files a/bild.png and b/bild.png differ', t },
    });

    expect(container.querySelector('pre')?.textContent).toContain('Binary files');
  });
});
