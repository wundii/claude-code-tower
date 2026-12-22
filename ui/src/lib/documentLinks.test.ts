import { describe, expect, it, vi } from 'vitest';
import type { Bridge, TextDocument } from './bridge';
import { DocumentFinder } from './documentLinks';

const PAGE: TextDocument = { name: 'docs/a.html', path: '/work/docs/a.html', kind: 'page' };

function finderThatFinds(found: TextDocument[]) {
  const findTextDocuments = vi.fn<Bridge['findTextDocuments']>(async () => found);

  return { finder: new DocumentFinder({ findTextDocuments }), findTextDocuments };
}

describe('DocumentFinder', () => {
  it('asks once for the names of one moment and tells each what was found', async () => {
    const { finder, findTextDocuments } = finderThatFinds([PAGE]);

    const answers = await Promise.all([
      finder.find('/work', 'docs/a.html'),
      finder.find('/work', 'docs/fehlt.pdf'),
      finder.find('/work', 'docs/a.html'),
    ]);

    expect(answers).toEqual([PAGE, null, PAGE]);
    expect(findTextDocuments).toHaveBeenCalledTimes(1);
    expect(findTextDocuments).toHaveBeenCalledWith('/work', ['docs/a.html', 'docs/fehlt.pdf']);
  });

  it('asks for each folder by itself, and again the next time', async () => {
    const { finder, findTextDocuments } = finderThatFinds([]);

    await Promise.all([finder.find('/a', 'x.html'), finder.find(null, '/b/y.pdf')]);
    await finder.find('/a', 'x.html');

    expect(findTextDocuments.mock.calls).toEqual([
      ['/a', ['x.html']],
      [null, ['/b/y.pdf']],
      ['/a', ['x.html']],
    ]);
  });

  it('finds nothing if the core cannot be asked', async () => {
    const finder = new DocumentFinder({
      findTextDocuments: () => Promise.reject(new Error('no core')),
    });

    expect(await finder.find('/work', 'docs/a.html')).toBeNull();
  });
});
