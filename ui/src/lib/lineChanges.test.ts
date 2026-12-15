import { describe, expect, it } from 'vitest';
import { diffLines } from './diffLines';
import { highlight } from './highlight';
import { changedParts, escapeHtml, markParts, pairLines } from './lineChanges';

/** The changed lines with what differs in brackets. */
function marked(diff: string): string[] {
  const { rows } = diffLines(`@@ -1,9 +1,9 @@\n${diff}\n`)!;
  const parts = changedParts(rows);

  return rows.flatMap((row) =>
    row.kind === 'added' || row.kind === 'removed'
      ? [markParts(row.text, parts.get(row) ?? []).replaceAll(/<\/?mark>/g, '|')]
      : [],
  );
}

describe('changedParts', () => {
  it('finds the words that differ', () => {
    expect(
      marked('-  fn changes(&self) -> Vec {\n+  fn changes(&self, count: usize) -> Vec {'),
    ).toEqual(['  fn changes(&self) -> Vec {', '  fn changes(&self|, count: usize|) -> Vec {']);
    expect(marked('-const limit = 80;\n+const limit = 95;')).toEqual([
      'const limit = |80|;',
      'const limit = |95|;',
    ]);
  });

  it('shows a change of nothing but blanks', () => {
    expect(marked('-  return a;\n+    return a;')).toEqual(['|  |return a;', '|    |return a;']);
  });

  it('marks nothing in lines that have little in common', () => {
    expect(marked('-Alles neu macht der Mai\n+const x = compute(y);')).toEqual([
      'Alles neu macht der Mai',
      'const x = compute(y);',
    ]);
    expect(marked('+only new')).toEqual(['only new']);
  });

  it('finds the line that belongs to another one behind new lines', () => {
    expect(marked('-let total = sum(list);\n+// Counts all.\n+let total = sum(items);')).toEqual([
      'let total = sum(|list|);',
      '// Counts all.',
      'let total = sum(|items|);',
    ]);
  });

  it('copes with very long lines and blocks', () => {
    const long = Array.from({ length: 5000 }, (_, index) => `w${index}`).join(' ');
    const pairs = pairLines([`a ${long} b`], [`a ${long.toUpperCase()} b`]);
    expect(pairs.length).toBeLessThan(2);

    const block = Array.from({ length: 2000 }, (_, index) => `const value${index} = 1;`);
    const changed = block.map((line) => line.replace('= 1', '= 2'));
    expect(pairLines(block, changed)).toHaveLength(2000);
  });
});

describe('markParts', () => {
  it('counts what is seen, not the HTML, and never crosses an element', () => {
    const html = highlight('if (a < "b") {}', 'typescript')!;
    const all = markParts(html, [{ from: 4, to: 11 }]);
    const element = document.createElement('p');
    element.innerHTML = all;

    expect(element.textContent).toBe('if (a < "b") {}');
    const marks = [...element.querySelectorAll('mark')].map((mark) => mark.textContent);
    expect(marks.join('')).toBe('a < "b"');
  });

  it('leaves no way for HTML out of a file', () => {
    const line = '<img src=x onerror="alert(1)">';

    expect(markParts(escapeHtml(line), [{ from: 0, to: 4 }])).toBe(
      '<mark>&lt;img</mark> src=x onerror=&quot;alert(1)&quot;&gt;',
    );
  });
});
