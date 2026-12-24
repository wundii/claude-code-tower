import { describe, expect, it } from 'vitest';
import type { Question } from './bridge';
import { answerText, isRecommended, optionName, readAnswer } from './questionText';

function question(multiSelect: boolean, ...labels: string[]): Question {
  return {
    question: 'Was?',
    header: '',
    multiSelect,
    options: labels.map((label) => ({ label, description: '', preview: null })),
  };
}

describe('the texts of a question', () => {
  it('take what Claude recommends out of the name', () => {
    expect(optionName('SQLite (Recommended)')).toBe('SQLite');
    expect(isRecommended('SQLite (Empfohlen)')).toBe(true);
    expect(isRecommended('SQLite (klein)')).toBe(false);
    expect(optionName('SQLite (klein)')).toBe('SQLite (klein)');
  });

  it('read the options out of an answer, and what is left as own words', () => {
    const several = question(true, 'A', 'A, sofort', 'B');

    expect(readAnswer(several, 'B, A, sofort, aber leise')).toEqual({
      labels: ['B', 'A, sofort'],
      own: 'aber leise',
    });
    expect(readAnswer(several, 'A')).toEqual({ labels: ['A'], own: '' });
  });

  it('take a sentence that begins with the only option as own words', () => {
    const one = question(false, 'SQLite', 'JSON');

    expect(readAnswer(one, 'SQLite, aber mit Sicherung')).toEqual({
      labels: [],
      own: 'SQLite, aber mit Sicherung',
    });
    expect(readAnswer(one, 'SQLite')).toEqual({ labels: ['SQLite'], own: '' });
  });

  it('show an answer without what Claude hung on the names', () => {
    expect(answerText(question(true, 'A (Recommended)', 'B'), 'A (Recommended), B, nachts')).toBe(
      'A, B, nachts',
    );
  });
});
