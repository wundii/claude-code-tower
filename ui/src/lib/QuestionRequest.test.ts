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
    { label: 'ESLint', description: 'der Standard' },
    { label: 'Biome', description: 'schneller' },
  ],
};
const several: Question = {
  question: 'Wo soll er laufen?',
  header: 'Ausführung',
  multiSelect: true,
  options: [
    { label: 'Beim Commit', description: '' },
    { label: 'In der CI', description: '' },
  ],
};

async function show(questions: Question[], answer: Answer = { kind: 'open' }) {
  const t = createTranslate((await createExampleBridge().loadAppShell()).texts);
  const onAnswer = vi.fn();

  render(QuestionRequest, { props: { questions, answer, t, onAnswer } });

  const submit = () => screen.getByRole('button', { name: t('console.question.submit') });
  const own = (question: Question) =>
    screen.getByLabelText(`${question.question} ${t('console.question.other')}`);

  return { t, onAnswer, submit, own };
}

describe('QuestionRequest', () => {
  it('shows each question with its options', async () => {
    await show([one, several]);

    expect(screen.getByText('Welcher Linter?')).toBeTruthy();
    expect(screen.getByRole('button', { name: /ESLint/ })).toBeTruthy();
    expect(screen.getAllByRole('checkbox')).toHaveLength(2);
  });

  it('answers a single question with one answer by one click', async () => {
    const { onAnswer } = await show([one]);

    await fireEvent.click(screen.getByRole('button', { name: /Biome/ }));

    expect(onAnswer).toHaveBeenCalledWith([['Biome']]);
  });

  it('answers several questions only when each has an answer', async () => {
    const { onAnswer, submit } = await show([one, several]);

    await fireEvent.click(screen.getByRole('button', { name: /ESLint/ }));
    expect(onAnswer).not.toHaveBeenCalled();
    expect((submit() as HTMLButtonElement).disabled).toBe(true);

    await fireEvent.click(screen.getByLabelText(/Beim Commit/));
    await fireEvent.click(screen.getByLabelText(/In der CI/));
    await fireEvent.click(submit());

    expect(onAnswer).toHaveBeenCalledWith([['ESLint'], ['Beim Commit', 'In der CI']]);
  });

  it('takes a checkbox back when it is clicked again', async () => {
    const { onAnswer, submit } = await show([several]);

    await fireEvent.click(screen.getByLabelText(/Beim Commit/));
    await fireEvent.click(screen.getByLabelText(/In der CI/));
    await fireEvent.click(screen.getByLabelText(/Beim Commit/));
    await fireEvent.click(submit());

    expect(onAnswer).toHaveBeenCalledWith([['In der CI']]);
  });

  it("takes the user's own words instead of an option", async () => {
    const { onAnswer, submit, own } = await show([one, several]);

    await fireEvent.click(screen.getByRole('button', { name: /ESLint/ }));
    await fireEvent.input(own(one), { target: { value: 'oxlint' } });
    await fireEvent.click(screen.getByLabelText(/In der CI/));
    await fireEvent.input(own(several), { target: { value: 'nachts' } });
    await fireEvent.click(submit());

    expect(onAnswer).toHaveBeenCalledWith([['oxlint'], ['In der CI', 'nachts']]);
  });

  it('shows the answers that were given, without anything to click', async () => {
    await show([one, several], { kind: 'given', answers: ['Biome', 'Beim Commit, In der CI'] });

    expect(screen.getByText('Biome')).toBeTruthy();
    expect(screen.getByText('Beim Commit, In der CI')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('says so if the questions can no longer be answered', async () => {
    const { t } = await show([one], { kind: 'dropped' });

    expect(screen.getByText(t('console.request.dropped'))).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
