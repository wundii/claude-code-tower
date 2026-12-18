import { describe, expect, it } from 'vitest';
import type { CodeToken } from './bridge';
import { withTokens } from './codeTokens';
import { highlight } from './highlight';

const token = (
  line: number,
  column: number,
  length: number,
  kind: CodeToken['kind'],
  deprecated = false,
): CodeToken => ({
  line,
  column,
  length,
  kind,
  deprecated,
});

describe('withTokens', () => {
  it('puts a span around each name, also inside the parts of highlight.js', () => {
    const code = '<?php\n$invoice = new Invoice();\n$invoice->old();\n';
    const html = highlight(code, 'php') ?? '';

    const out = withTokens(html, code, [
      token(1, 0, 8, 'variable'),
      token(1, 15, 7, 'type'),
      token(2, 10, 3, 'function', true),
    ]);

    expect(out).toContain('<span class="token variable" data-at="1:0">$invoice</span>');
    expect(out).toContain('<span class="token type" data-at="1:15">Invoice</span>');
    expect(out).toContain('<span class="token function deprecated" data-at="2:10">old</span>');
    // The text stays the same.
    const text = (s: string) => s.replace(/<[^>]*>/g, '');
    expect(text(out)).toBe(text(html));
  });

  it('counts an escaped character as one', () => {
    const code = 'a < b && $x';
    const html = 'a &lt; b &amp;&amp; <span class="hljs-variable">$x</span>';

    expect(withTokens(html, code, [token(0, 9, 2, 'variable')])).toBe(
      'a &lt; b &amp;&amp; <span class="hljs-variable"><span class="token variable" data-at="0:9">$x</span></span>',
    );
  });

  it('leaves a name that would cross the edge of a part to highlight.js', () => {
    const code = 'ab cd';
    const html = 'a<span class="x">b c</span>d';

    expect(withTokens(html, code, [token(0, 0, 2, 'type')])).toBe(html);
  });

  it('leaves out tokens beyond the code or across lines', () => {
    const code = 'ab\ncd';

    expect(withTokens(code, code, [token(5, 0, 2, 'type'), token(0, 1, 4, 'type')])).toBe(code);
  });
});
