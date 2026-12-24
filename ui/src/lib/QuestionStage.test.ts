import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createExampleBridge } from './bridge';
import type { Question } from './bridge';
import { createTranslate } from './i18n';
import { QuestionDraft } from './questionDraft.svelte';
import QuestionStage from './QuestionStage.svelte';

const one: Question = {
  question: 'Welcher Linter?',
  header: 'Linter',
  multiSelect: false,
  options: [
    { label: 'ESLint (Recommended)', description: 'der Standard', preview: 'eslint .' },
    { label: 'Biome', description: 'schneller', preview: 'biome check' },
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

async function show(questions: Question[]) {
  const t = createTranslate((await createExampleBridge().loadAppShell()).texts);
  const draft = new QuestionDraft(questions);
  const onAnswer = vi.fn(() => draft.result);
  const onRead = vi.fn();
  // The user has not pressed a key for a while.
  let now = 10_000;
  const clock = vi.spyOn(performance, 'now').mockImplementation(() => now);

  render(QuestionStage, { props: { draft, t, onAnswer, onRead } });
  const pause = (milliseconds: number) => (now += milliseconds);

  const stage = () => screen.getByRole('region');
  const press = (key: string) => fireEvent.keyDown(document.activeElement ?? stage(), { key });
  const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });
  const own = (question: Question) =>
    screen.getByLabelText(`${question.question} ${t('console.question.other')}`);

  return { t, draft, onAnswer, onRead, stage, press, pause, button, own, clock };
}

afterEach(() => vi.restoreAllMocks());

describe('QuestionStage', () => {
  it('shows one question at a time and says what Claude recommends', async () => {
    const { t } = await show([one, several]);

    expect(screen.getByRole('heading', { name: 'Welcher Linter?' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Wo soll er laufen?' })).toBeNull();
    expect(screen.getByText('ESLint')).toBeTruthy();
    expect(screen.getByText(t('console.question.recommended'))).toBeTruthy();
  });

  it('answers a single question with one answer by one click, with the whole label', async () => {
    const { onAnswer } = await show([one]);

    await fireEvent.click(screen.getByRole('button', { name: /ESLint/ }));

    await waitFor(() => expect(onAnswer).toHaveReturnedWith([['ESLint (Recommended)']]));
  });

  it('goes on to the next question and sends all of them after the last', async () => {
    const { t, onAnswer, button } = await show([one, several]);

    await fireEvent.click(screen.getByRole('button', { name: /Biome/ }));
    await screen.findByRole('heading', { name: 'Wo soll er laufen?' });
    expect(onAnswer).not.toHaveBeenCalled();
    expect(button(t('console.question.submit')).disabled).toBe(true);

    await fireEvent.click(screen.getByRole('checkbox', { name: /Beim Commit/ }));
    await fireEvent.click(screen.getByRole('checkbox', { name: /In der CI/ }));
    await fireEvent.click(screen.getByRole('checkbox', { name: /Beim Commit/ }));
    await fireEvent.click(button(t('console.question.submit')));

    expect(onAnswer).toHaveReturnedWith([['Biome'], ['In der CI']]);
  });

  it('leads back to a question that is answered and keeps what was picked', async () => {
    const { button } = await show([one, several]);
    await fireEvent.click(screen.getByRole('button', { name: /Biome/ }));
    await screen.findByRole('heading', { name: 'Wo soll er laufen?' });

    await fireEvent.click(button('Linter'));

    const biome = screen.getByRole('button', { name: /Biome/ });
    expect(biome.getAttribute('aria-pressed')).toBe('true');
  });

  it("takes the user's own words instead of the one option, and beside several", async () => {
    const { t, onAnswer, button, own, press } = await show([one, several]);

    await fireEvent.input(own(one), { target: { value: 'oxlint' } });
    own(one).focus();
    await press('Enter');
    await fireEvent.click(screen.getByRole('checkbox', { name: /In der CI/ }));
    await fireEvent.input(own(several), { target: { value: 'nachts' } });
    await fireEvent.click(button(t('console.question.submit')));

    expect(onAnswer).toHaveReturnedWith([['oxlint'], ['In der CI', 'nachts']]);
  });

  it('is answered with the keys alone', async () => {
    const { onAnswer, press, pause } = await show([one, several]);
    pause(1000);

    await press('ArrowDown');
    await press('Enter');
    await screen.findByRole('heading', { name: 'Wo soll er laufen?' });
    await press('2');
    await press(' ');
    await press(' ');
    await press('Enter');

    expect(onAnswer).toHaveReturnedWith([['Biome'], ['In der CI']]);
  });

  it('takes no key for an answer while the user is still typing', async () => {
    const { draft, press, pause } = await show([one]);

    pause(200);
    await press('1');
    pause(200);
    await press('Enter');
    expect(draft.answered(0)).toBe(false);

    pause(700);
    await press('2');
    expect(draft.result).toEqual([['Biome']]);
  });

  it('opens the preview of the option the user stands on and leaves it open', async () => {
    const { press, pause } = await show([one]);
    pause(1000);
    expect(screen.getByText('eslint .')).toBeTruthy();
    expect(screen.queryByText('biome check')).toBeNull();

    await press('ArrowDown');

    expect(screen.getByText('biome check')).toBeTruthy();
    expect(screen.getByText('eslint .')).toBeTruthy();
  });

  it('leads to the conversation with its button and with Escape', async () => {
    const { t, onRead, press, button } = await show([one]);

    await fireEvent.click(button(t('console.question.read')));
    await press('Escape');

    expect(onRead).toHaveBeenCalledTimes(2);
  });

  it('leaves the keyboard to a field elsewhere in the window', async () => {
    const elsewhere = document.createElement('input');
    document.body.append(elsewhere);
    elsewhere.focus();

    await show([one]);

    expect(document.activeElement).toBe(elsewhere);
    elsewhere.remove();
  });
});
