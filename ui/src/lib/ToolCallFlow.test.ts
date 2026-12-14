import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import { createExampleBridge, type ToolCall } from './bridge';
import { createTranslate } from './i18n';
import ToolCallFlow from './ToolCallFlow.svelte';

const t = createTranslate((await createExampleBridge().loadAppShell()).texts);

const BASH: ToolCall = {
  id: 't1',
  name: 'Bash',
  description: 'Listet die Befehle des Makefiles auf',
  mainField: { name: 'command', value: 'make help', language: 'bash' },
  fields: [
    { name: 'timeout', value: '10000', language: '' },
    { name: 'notes', value: 'eins\nzwei', language: '' },
  ],
  output: 'make: Kommando nicht gefunden\n\nExit code 127',
  outputShortened: false,
  outputLines: 3,
  failed: true,
  exitCode: 127,
  durationMillis: 400,
  questions: null,
  answers: null,
};

function show(call: ToolCall, outcome: 'running' | 'failed' | 'succeeded' = 'failed') {
  const onOpenFile = vi.fn();
  const { container } = render(ToolCallFlow, {
    props: { call, outcome, locale: 'de', t, onOpenFile },
  });

  return { container, onOpenFile };
}

describe('ToolCallFlow', () => {
  it('names what the call is for beside the step it was called in', () => {
    show(BASH);

    const called = screen.getByText(t('console.tool.called'));
    expect(called.textContent).toContain('Listet die Befehle des Makefiles auf');
  });

  it('shows the main field as code and a short field beside its name', () => {
    const { container } = show(BASH);

    expect(container.querySelector('.main code')?.textContent).toBe('make help');
    const pair = container.querySelector('.pair');
    expect(pair?.querySelector('.name')?.textContent).toBe('timeout');
    expect(pair?.querySelector('.value')?.textContent).toBe('10000');
    expect(container.querySelector('.field .name')?.textContent).toBe('notes');
  });

  it('counts the lines of the output and says how the call ended', () => {
    const { container } = show(BASH);

    expect(screen.getByText(t('console.tool.output_lines', { count: '3' }))).toBeTruthy();
    const result = container.querySelector('.end.failed .result')?.textContent ?? '';
    expect(result).toContain(t('console.tool.outcome_failed'));
    expect(result).toContain(t('console.tool.exit_code', { code: '127' }));
    expect(result).toContain(t('console.tool.took', { duration: '0,4 s' }));
  });

  it('shows 30 lines of a long block until the others are asked for', async () => {
    const lines = Array.from({ length: 40 }, (_, line) => `Zeile ${line + 1}`);
    show({ ...BASH, output: lines.join('\n'), outputLines: 40 }, 'succeeded');

    expect(screen.getByText(/Zeile 30/)).toBeTruthy();
    expect(screen.queryByText(/Zeile 31/)).toBeNull();
    await fireEvent.click(
      screen.getByRole('button', { name: t('console.code.more_lines', { count: '10' }) }),
    );
    expect(screen.getByText(/Zeile 40/)).toBeTruthy();
    expect(screen.getByRole('button', { name: t('console.code.fewer_lines') })).toBeTruthy();
  });

  it('folds a long command as well', () => {
    const command = Array.from({ length: 35 }, (_, line) => `echo ${line + 1}`).join('\n');
    show({ ...BASH, mainField: { name: 'command', value: command, language: '' } });

    expect(
      screen.getByRole('button', { name: t('console.code.more_lines', { count: '5' }) }),
    ).toBeTruthy();
  });

  it('has no output step while the tool runs', () => {
    const { container } = show(
      { ...BASH, output: null, outputLines: 0, exitCode: null },
      'running',
    );

    expect(screen.queryByText(t('console.tool.output'))).toBeNull();
    expect(container.querySelector('.end.running .result')?.textContent).toContain(
      t('console.tool.outcome_running'),
    );
  });

  it('says that a finished call gave nothing back', () => {
    show({ ...BASH, output: '', outputLines: 0, exitCode: null }, 'succeeded');

    expect(screen.getByText(t('console.tool.no_output'))).toBeTruthy();
  });

  it('opens the file a file tool names', async () => {
    const read: ToolCall = {
      ...BASH,
      name: 'Read',
      description: null,
      mainField: { name: 'file_path', value: '/work/README.md', language: '' },
      fields: [],
    };
    const { onOpenFile } = show(read, 'succeeded');

    await fireEvent.click(
      screen.getByRole('button', { name: t('file.open', { path: '/work/README.md' }) }),
    );
    expect(onOpenFile).toHaveBeenCalledWith('/work/README.md');
  });
});
