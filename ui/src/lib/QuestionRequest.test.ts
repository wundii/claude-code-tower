import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import QuestionRequest from './QuestionRequest.svelte';
import { createExampleBridge } from './bridge';
import type { Answer, Question } from './bridge';
import { createTranslate } from './i18n';

const one: Question = {
  question: 'Welcher Linter?',
  header: 'Linter',
  multiSelect: false,
  options: [
    { label: 'ESLint', description: 'der Standard', preview: null },
    { label: 'Biome (Recommended)', description: 'schneller', preview: null },
  ],
};
const several: Question = {
  question: 'Wo soll er laufen?',
  header: 'Ausführung',
  multiSelect: true,
  options: [
    { label: 'Beim Commit', description: '', preview: null },
    { label: 'In der CI', description: '', preview: null },
  ],
};

async function show(answer: Answer, more: { query?: string; onBack?: () => void } = {}) {
  const t = createTranslate((await createExampleBridge().loadAppShell()).texts);

  render(QuestionRequest, { props: { questions: [one, several], answer, t, ...more } });

  return { t };
}

const GIVEN: Answer = {
  kind: 'given',
  answers: ['Biome (Recommended)', 'Beim Commit, In der CI, nachts'],
};

describe('QuestionRequest', () => {
  it('shows a line for each question with what was answered', async () => {
    const { t } = await show(GIVEN);

    expect(screen.getByRole('button', { name: /Linter\s+Biome$/ })).toBeTruthy();
    expect(screen.getByText('Beim Commit, In der CI, nachts')).toBeTruthy();
    expect(screen.getByText(t('console.question.answers'))).toBeTruthy();
    expect(screen.queryByText('Welcher Linter?')).toBeNull();
  });

  it('opens a question with all that could be chosen, and closes it again', async () => {
    const { t } = await show(GIVEN);
    const line = screen.getByRole('button', { name: /Ausführung/ });

    await fireEvent.click(line);
    expect(screen.getByText('Wo soll er laufen?')).toBeTruthy();
    expect(screen.getByText('Beim Commit').closest('li')?.classList.contains('picked')).toBe(true);
    expect(screen.getByText(t('console.question.own'))).toBeTruthy();
    expect(screen.getByText('nachts')).toBeTruthy();

    await fireEvent.click(line);
    expect(screen.queryByText('Wo soll er laufen?')).toBeNull();
  });

  it('opens the question the search found something in', async () => {
    await show(GIVEN, { query: 'STANDARD' });

    expect(screen.getByText('Welcher Linter?')).toBeTruthy();
    expect(screen.queryByText('Wo soll er laufen?')).toBeNull();
  });

  it('leads back to questions that are still open', async () => {
    const onBack = vi.fn();
    const { t } = await show({ kind: 'open' }, { onBack });

    await fireEvent.click(screen.getByRole('button', { name: t('console.question.back') }));

    expect(screen.getByText(t('console.question.waiting'))).toBeTruthy();
    expect(onBack).toHaveBeenCalledOnce();
  });

  it('says so if the questions can no longer be answered', async () => {
    const { t } = await show({ kind: 'dropped' });

    expect(screen.getAllByText(t('console.request.dropped'))).toHaveLength(2);
  });
});
