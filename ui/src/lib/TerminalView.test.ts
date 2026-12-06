import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import { createExampleBridge } from './bridge';
import { EXAMPLE_TERMINAL_GREETING } from './bridge/example';
import { createTranslate } from './i18n';
import { TerminalsState } from './terminals.svelte';
import { fakeScreens } from './terminals.testing';
import TerminalView from './TerminalView.svelte';

const shell = await createExampleBridge().loadAppShell();
const t = createTranslate(shell.texts);

async function shown() {
  const bridge = createExampleBridge();
  const terminals = new TerminalsState(bridge, fakeScreens().create);
  await terminals.open('beispiel-1');
  render(TerminalView, { props: { terminals, sessionId: 'beispiel-1', t } });

  return { bridge };
}

describe('TerminalView', () => {
  it('shows the screen of the session, with what the program wrote before', async () => {
    await shown();

    expect(screen.getByTestId('terminal-screen').textContent).toContain(EXAMPLE_TERMINAL_GREETING);
  });

  it('takes the session back to Tower', async () => {
    const { bridge } = await shown();

    await fireEvent.click(screen.getByRole('button', { name: t('terminal.back') }));

    const session = (await bridge.listSessions()).find((each) => each.id === 'beispiel-1');
    expect(session?.state).toBe('resting');
  });
});
