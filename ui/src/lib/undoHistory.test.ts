import { describe, expect, it } from 'vitest';
import { UndoHistory } from './undoHistory';

const ID = 'a';

function history() {
  const clock = { now: 0 };
  const undo = new UndoHistory(() => clock.now);
  undo.note(ID, '');

  /** Notes the text letter by letter, behind `before`. */
  const type = (text: string, before = '') => {
    for (let end = 1; end <= text.length; end += 1) undo.note(ID, before + text.slice(0, end));
  };

  return { clock, undo, type };
}

describe('UndoHistory', () => {
  it('takes back what was put in as a whole and brings it again', () => {
    const { undo } = history();
    undo.note(ID, 'Sieh: Ende');
    undo.note(ID, 'Sieh: eingefügt Ende');

    expect(undo.undo(ID)).toEqual({ text: 'Sieh: Ende', caret: 6 });
    expect(undo.redo(ID)).toEqual({ text: 'Sieh: eingefügt Ende', caret: 16 });
    expect(undo.redo(ID)).toBeNull();
  });

  it('takes back typed text word by word', () => {
    const { undo, type } = history();
    type('eins zwei');

    expect(undo.undo(ID)?.text).toBe('eins ');
    expect(undo.undo(ID)?.text).toBe('');
    expect(undo.undo(ID)).toBeNull();
  });

  it('begins a new step after a pause', () => {
    const { clock, undo, type } = history();
    type('ab');
    clock.now = 5000;
    type('cd', 'ab');

    expect(undo.undo(ID)?.text).toBe('ab');
  });

  it('takes letters that were deleted on end as one step', () => {
    const { undo } = history();
    for (const text of ['hallo', 'hall', 'hal', 'ha']) undo.note(ID, text);

    expect(undo.undo(ID)).toEqual({ text: 'hallo', caret: 5 });
  });

  it('has nothing to bring again once something else was written', () => {
    const { undo } = history();
    undo.note(ID, 'eingefügt');
    undo.undo(ID);

    undo.note(ID, 'x');

    expect(undo.redo(ID)).toBeNull();
  });

  it('keeps the steps of each session apart', () => {
    const { undo } = history();
    undo.note(ID, 'eingefügt');
    undo.note('b', 'anderes');

    expect(undo.undo('b')).toBeNull();
    expect(undo.undo(ID)?.text).toBe('');
  });

  it('knows nothing any more of a text that is forgotten', () => {
    const { undo } = history();
    undo.note(ID, 'gesendet');

    undo.forget(ID);
    undo.note(ID, '');

    expect(undo.undo(ID)).toBeNull();
  });
});
