import { describe, expect, it } from 'vitest';
import { highlight } from './highlight';

describe('highlight', () => {
  it.each([
    ['php', '<?php echo "hi";'],
    ['mysql', 'SELECT id FROM users;'],
    ['rust', 'fn main() {}'],
    ['python', 'def main(): pass'],
    ['bash', 'if true; then echo hi; fi'],
    ['yml', 'name: tower'],
    ['json', '{"name": "tower"}'],
    ['xml', '<a href="x">y</a>'],
    ['go', 'func main() { fmt.Println("hi") }'],
    ['golang', 'package main'],
  ])('colours %s', (language, code) => {
    expect(highlight(code, language)).toContain('<span class="hljs-');
  });

  it('knows a language whatever its case', () => {
    expect(highlight('fn main() {}', 'Rust')).toContain('hljs-keyword');
  });

  it('escapes what could be markup in the code', () => {
    const html = highlight('echo "<script>alert(1)</script>"', 'bash');

    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });

  it('has nothing for a language it does not know or that is not named', () => {
    expect(highlight('x', 'klingon')).toBeNull();
    expect(highlight('x', '')).toBeNull();
  });
});
