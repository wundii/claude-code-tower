import { render, screen } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import { createExampleBridge, type Entry } from './bridge';
import { createTranslate } from './i18n';
import TurnActivity from './TurnActivity.svelte';

const shell = await createExampleBridge().loadAppShell();
const t = createTranslate(shell.texts);

const conversation: Entry[] = [
  { kind: 'user', text: 'Go', sentSeconds: 1000 },
  {
    kind: 'tool',
    id: 't1',
    name: 'Bash',
    summary: 'make test',
    outcome: 'running',
    steps: [],
    task: null,
  } as Entry,
];

describe('TurnActivity', () => {
  it('says that Claude works and for how long', () => {
    render(TurnActivity, { props: { conversation, locale: 'de', t, now: () => 1065 } });

    expect(
      screen.getByRole('status', { name: t('console.activity.spoken', { time: '1:05' }) }),
    ).toBeTruthy();
    expect(screen.getByText(t('console.activity.working'))).toBeTruthy();
  });

  it('starts at zero when the start of the turn is not known', () => {
    render(TurnActivity, { props: { conversation: [], locale: 'de', t, now: () => 1065 } });

    expect(
      screen.getByRole('status', { name: t('console.activity.spoken', { time: '0:00' }) }),
    ).toBeTruthy();
  });

  it('shows how many tokens Claude has written in the turn, in short', () => {
    render(TurnActivity, {
      props: { conversation, tokens: 2340, locale: 'de', t, now: () => 1065 },
    });

    expect(screen.getByText(t('console.activity.tokens', { count: '2,3k' }))).toBeTruthy();
  });

  it('shows no tokens before the first answer is written', () => {
    render(TurnActivity, { props: { conversation, locale: 'de', t, now: () => 1065 } });

    expect(screen.queryByText(/Token/)).toBeNull();
  });

  it('says quietly that work goes on in the background, without time or tokens', () => {
    const { container } = render(TurnActivity, {
      props: { conversation, tokens: 2340, background: true, locale: 'de', t, now: () => 1065 },
    });

    expect(screen.getByRole('status', { name: t('console.activity.background') })).toBeTruthy();
    expect(screen.queryByText(t('console.activity.working'))).toBeNull();
    expect(screen.queryByText(t('console.activity.elapsed', { time: '1:05' }))).toBeNull();
    expect(screen.queryByText(/Token/)).toBeNull();
    expect(container.querySelector('.activity.background')).toBeTruthy();
  });
});
