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
      t('diff.line', { line: '3' }),
    );
    expect(container.querySelector('.section')?.textContent).toContain('fn main()');
    const removed = container.querySelector('.line.removed');
    expect(removed?.querySelector('.text')?.textContent).toBe('old');
    expect([...removed!.querySelectorAll('.number')].map((n) => n.textContent)).toEqual(['4', '']);
    const added = container.querySelector('.line.added');
    expect([...added!.querySelectorAll('.number')].map((n) => n.textContent)).toEqual(['', '4']);
  });

  it('shows the text as it is when it cannot be taken apart', () => {
    const { container } = render(DiffView, {
      props: { diff: 'Binary files a/bild.png and b/bild.png differ', t },
    });

    expect(container.querySelector('pre')?.textContent).toContain('Binary files');
  });
});
