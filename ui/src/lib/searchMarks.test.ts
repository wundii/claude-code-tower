import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearMarks,
  clearTextMarks,
  firstMatchInView,
  firstPlace,
  HIT_ATTRIBUTE,
  markHits,
  markText,
  markTextRanges,
  textRanges,
} from './searchMarks';

/** A conversation as the console draws it: each element says which entry it shows. */
function conversation(...entries: string[]): HTMLElement {
  const element = document.createElement('div');
  element.innerHTML = entries
    .map((entry, index) => `<div data-entry="${index}">${entry}</div>`)
    .join('');
  document.body.append(element);

  return element;
}

/** Stands in for the browser's highlights and keeps what was painted. */
function fakeHighlights(): Map<string, { ranges: Range[] }> {
  const painted = new Map<string, { ranges: Range[] }>();
  vi.stubGlobal('CSS', { highlights: painted });
  vi.stubGlobal(
    'Highlight',
    class {
      ranges: Range[];

      constructor(...ranges: Range[]) {
        this.ranges = ranges;
      }
    },
  );

  return painted;
}

function texts(painted: Map<string, { ranges: Range[] }>, name: string): string[] {
  return (painted.get(name)?.ranges ?? []).map((range) => range.toString());
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

describe('markHits', () => {
  it('marks a text in a line of a diff whose colours cut it into pieces', () => {
    const line = '<span class="text"><i>const</i> rules = <b>true</b>;</span>';
    const drawn = conversation(`<div class="diff"><div>${line}</div><div>${line}</div></div>`);
    const painted = fakeHighlights();

    markHits(drawn, [0], 0, 'const rules = true');

    expect(texts(painted, 'tower-search-current')).toEqual([
      'const rules = true',
      'const rules = true',
    ]);
    expect(firstPlace(drawn.children[0]!, 'rules')?.className).toBe('text');
  });

  it('marks the entry of the current hit and gives its element', () => {
    const drawn = conversation('make dev', 'nothing', 'make test');

    const current = markHits(drawn, [0, 2], 1, 'make');

    expect(current).toBe(drawn.children[2]);
    expect(drawn.children[2]!.getAttribute(HIT_ATTRIBUTE)).toBe('current');
    expect(drawn.querySelectorAll(`[${HIT_ATTRIBUTE}]`)).toHaveLength(1);
  });

  it('moves the mark when another hit becomes the current one', () => {
    const drawn = conversation('make dev', 'make test');
    markHits(drawn, [0, 1], 0, 'make');

    markHits(drawn, [0, 1], 1, 'make');

    expect(drawn.children[0]!.hasAttribute(HIT_ATTRIBUTE)).toBe(false);
    expect(drawn.children[1]!.getAttribute(HIT_ATTRIBUTE)).toBe('current');
  });

  it('finds the entries by their place where several share an element', () => {
    const drawn = conversation('two agents: make, test', 'make dev');
    drawn.children[0]!.setAttribute('data-entry', '0 1');
    drawn.children[1]!.setAttribute('data-entry', '2');

    expect(markHits(drawn, [1, 2], 0, 'make')).toBe(drawn.children[0]);
    expect(markHits(drawn, [1, 2], 1, 'make')).toBe(drawn.children[1]);
  });

  it('marks nothing without hits', () => {
    const drawn = conversation('make dev');

    expect(markHits(drawn, [], 0, 'nothing')).toBeNull();
    expect(drawn.querySelectorAll(`[${HIT_ATTRIBUTE}]`)).toHaveLength(0);
  });

  it('works in a browser without highlights', () => {
    vi.stubGlobal('CSS', {});
    const drawn = conversation('make dev');

    expect(markHits(drawn, [0], 0, 'make')).toBe(drawn.children[0]);
  });

  it('paints every place of the text, those of the current hit apart', () => {
    const painted = fakeHighlights();
    const drawn = conversation('Make and <b>make</b> again', 'no hit', '<code>make help</code>');

    markHits(drawn, [0, 2], 1, 'MAKE');

    expect(texts(painted, 'tower-search')).toEqual(['Make', 'make']);
    expect(texts(painted, 'tower-search-current')).toEqual(['make']);
  });

  it('paints only in the entries that are hits', () => {
    const painted = fakeHighlights();
    const drawn = conversation('make dev', 'make, but left out by the lens');

    markHits(drawn, [0], 0, 'make');

    expect(texts(painted, 'tower-search')).toEqual([]);
    expect(texts(painted, 'tower-search-current')).toEqual(['make']);
  });
});

describe('clearMarks', () => {
  it('takes the marks and the paint away', () => {
    const painted = fakeHighlights();
    const drawn = conversation('make dev');
    markHits(drawn, [0], 0, 'make');

    clearMarks(drawn);

    expect(drawn.querySelectorAll(`[${HIT_ATTRIBUTE}]`)).toHaveLength(0);
    expect(painted.size).toBe(0);
  });

  it('does nothing without a conversation', () => {
    expect(() => clearMarks(undefined)).not.toThrow();
  });
});

describe('firstMatchInView', () => {
  /** Gives the conversation and its entries places on the screen. */
  function placed(top: number, bottoms: number[]): HTMLElement {
    const drawn = conversation(...bottoms.map(() => 'entry'));
    drawn.getBoundingClientRect = () => ({ top }) as DOMRect;
    bottoms.forEach((bottom, index) => {
      drawn.children[index]!.getBoundingClientRect = () => ({ bottom }) as DOMRect;
    });

    return drawn;
  }

  it('starts at the first hit that is in view or below', () => {
    const drawn = placed(100, [20, 80, 150, 300]);

    expect(firstMatchInView(drawn, [0, 1, 2, 3])).toBe(2);
    expect(firstMatchInView(drawn, [0, 3])).toBe(1);
  });

  it('starts at the last hit if all lie above', () => {
    const drawn = placed(100, [20, 80, 150]);

    expect(firstMatchInView(drawn, [0, 1])).toBe(1);
  });

  it('starts at the first place without hits', () => {
    expect(firstMatchInView(placed(0, []), [])).toBe(0);
  });
});

describe('markText', () => {
  it('marks every place in a code, however its colours cut it', () => {
    const [code] = conversation('<i>pub</i> <b>fn</b> main\nPUB FN rest').children;
    const painted = fakeHighlights();

    markText(code!, ' pub fn ');
    expect(texts(painted, 'tower-file-search')).toEqual(['pub fn', 'PUB FN']);

    clearTextMarks();
    expect(painted.has('tower-file-search')).toBe(false);
  });

  it('finds the places behind a letter that grows in lower case', () => {
    const [code] = conversation('İ limit').children;
    const painted = fakeHighlights();

    markText(code!, 'LIMIT');

    expect(texts(painted, 'tower-file-search')).toEqual(['limit']);
  });

  it('lets the current place of a search in the file stand out', () => {
    const [code] = conversation('<i>let</i> a = 1;\nlet b = a;\nLET c').children;
    const painted = fakeHighlights();

    const ranges = textRanges(code!, 'let');
    markTextRanges(ranges, 1);

    expect(ranges).toHaveLength(3);
    expect(texts(painted, 'tower-file-search')).toEqual(['let', 'LET']);
    expect(texts(painted, 'tower-file-search-current')).toEqual(['let']);
    clearTextMarks();
    expect(painted.has('tower-file-search-current')).toBe(false);
  });
});
