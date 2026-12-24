import { render, screen } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import { createExampleBridge, type ToolCall } from './bridge';
import { createTranslate } from './i18n';
import ToolCallFlow from './ToolCallFlow.svelte';

const asked: ToolCall = {
  id: 'q1',
  name: 'AskUserQuestion',
  description: null,
  mainField: null,
  fields: [{ name: 'questions', value: '[{"question": "Welche Farbe?"}]', language: '' }],
  output: null,
  outputShortened: false,
  outputLines: 0,
  failed: false,
  exitCode: null,
  durationMillis: null,
  questions: [
    {
      question: 'Welche Farbe?',
      header: 'Farbe',
      multiSelect: false,
      options: [
        { label: 'Blau', description: 'kühl', preview: null },
        { label: 'Rot', description: 'warm', preview: null },
      ],
    },
  ],
  answers: null,
};

async function translate() {
  return createTranslate((await createExampleBridge().loadAppShell()).texts);
}

describe('the questions of a tool call', () => {
  it('show the answers given as in the conversation, not the fields as JSON', async () => {
    const t = await translate();
    render(ToolCallFlow, {
      props: {
        call: { ...asked, output: 'answered', outputLines: 1, answers: ['Blau'] },
        outcome: 'succeeded',
        locale: 'de',
        t,
      },
    });

    expect(screen.getByRole('button', { name: /Farbe\s+Blau/ })).toBeTruthy();
    expect(screen.queryByText('questions')).toBeNull();
    expect(screen.queryByText(t('console.tool.output'))).toBeNull();
  });

  it('show the options without a way to answer while there is no answer', async () => {
    const t = await translate();
    render(ToolCallFlow, { props: { call: asked, outcome: 'running', locale: 'de', t } });

    expect(screen.getByText('Welche Farbe?')).toBeTruthy();
    expect(screen.getByText('Rot')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Rot/ })).toBeNull();
    expect(screen.queryByRole('button', { name: t('console.question.submit') })).toBeNull();
    expect(screen.queryByPlaceholderText(t('console.question.other'))).toBeNull();
  });

  it('say why there is no answer when the tool tells', async () => {
    const t = await translate();
    render(ToolCallFlow, {
      props: {
        call: { ...asked, output: 'The user declined.', outputLines: 1, failed: true },
        outcome: 'failed',
        locale: 'de',
        t,
      },
    });

    expect(screen.getByText(t('console.tool.output'))).toBeTruthy();
    expect(screen.getByText('The user declined.')).toBeTruthy();
  });
});
