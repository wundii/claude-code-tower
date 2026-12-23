import { expect, it } from 'vitest';
import { colouredParts } from './colours';
import { indentOf } from './indent';

it('gives the stretches of highlight.js where they stand in the text', () => {
  const code = '$a = "<b> & c"; // d';
  const parts = colouredParts(code, 'php').map(({ from, to, name }) => [
    code.slice(from, to),
    name,
  ]);

  expect(parts).toContainEqual(['$a', 'hljs-variable']);
  expect(parts).toContainEqual(['"<b> & c"', 'hljs-string']);
  expect(parts).toContainEqual(['// d', 'hljs-comment']);
});

it('has no colours for a language it does not know', () => {
  expect(colouredParts('a', 'gibt-es-nicht')).toEqual([]);
});

it('takes the step to the right from the file', () => {
  expect(indentOf('a\n\tb\n\tc')).toEqual({ tabs: true, width: 4 });
  expect(indentOf('a\n  b\n    c\n  d')).toEqual({ tabs: false, width: 2 });
  expect(indentOf('a\nb')).toEqual({ tabs: false, width: 4 });
});
