import { describe, expect, it } from 'vitest';
import { splitFrontMatter } from './frontMatter';

describe('splitFrontMatter', () => {
  it('takes the settings at the start apart from the document', () => {
    expect(splitFrontMatter('---\nname: x\ndescription: y\n---\n\n# Title\n')).toEqual({
      frontMatter: 'name: x\ndescription: y',
      body: '# Title\n',
    });
  });

  it('leaves a file without settings as it is', () => {
    expect(splitFrontMatter('# Title\n\n---\n\nText')).toEqual({
      frontMatter: null,
      body: '# Title\n\n---\n\nText',
    });
  });

  it('takes a first line of dashes that is never closed for a rule', () => {
    expect(splitFrontMatter('---\nText').frontMatter).toBeNull();
  });

  it('reads files with Windows line ends', () => {
    expect(splitFrontMatter('---\r\nname: x\r\n---\r\nText').frontMatter).toBe('name: x\r');
  });
});
