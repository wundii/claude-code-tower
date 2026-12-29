import { describe, expect, it } from 'vitest';
import { linesText, passageText } from './passage';

const passage = {
  path: '/shop/src/a.php',
  language: 'php',
  text: 'eins\nzwei\n',
  lines: { from: 3, to: 4 },
};

describe('a passage of a file', () => {
  it('says where it stands, seen from the project', () => {
    expect(passageText(passage, '/shop')).toBe('src/a.php:3-4\n```php\neins\nzwei\n```');
    expect(passageText(passage, '/sho')).toContain('/shop/src/a.php:3-4');
    expect(linesText(passage)).toBe('3–4');
  });

  it('is fenced by more backticks than it has itself', () => {
    const text = passageText({ ...passage, text: '```\nx\n```' }, '/shop');

    expect(text).toMatch(/^src\/a\.php:3-4\n````php\n/);
    expect(text).toMatch(/\n````$/);
  });
});
