import { describe, expect, it } from 'vitest';
import { createExampleBridge, type Bridge } from './bridge';
import { EXAMPLE_TERMINAL_GREETING } from './bridge/example';
import { TerminalsState } from './terminals.svelte';
import { fakeScreens } from './terminals.testing';

function setup(bridge: Bridge = createExampleBridge()) {
  const screens = fakeScreens();
  const errors: unknown[] = [];
  const terminals = new TerminalsState(bridge, screens.create, (error) => errors.push(error));

  return { bridge, screens, errors, terminals };
}

async function stateOf(bridge: Bridge, id: string) {
  return (await bridge.listSessions()).find((session) => session.id === id)?.state;
}

describe('TerminalsState', () => {
  it('hands a session to a terminal and shows what the program writes', async () => {
    const { bridge, screens, terminals } = setup();

    await terminals.open('beispiel-1', '/mcp');

    expect(await stateOf(bridge, 'beispiel-1')).toBe('inTerminal');
    expect(screens.made[0]!.text).toContain(EXAMPLE_TERMINAL_GREETING);
    expect(screens.made[0]!.text).toContain('/mcp');
  });

  it('passes what the user types to the program', async () => {
    const written: string[] = [];
    const example = createExampleBridge();
    const { screens, terminals } = setup({
      ...example,
      writeTerminal: async (sessionId, input) => {
        written.push(`${sessionId}:${input}`);
      },
    });
    await terminals.open('beispiel-1');

    screens.made[0]!.type('ls');

    expect(written).toEqual(['beispiel-1:ls']);
  });

  it('tells the program how large the screen is', async () => {
    const sizes: number[][] = [];
    const example = createExampleBridge();
    const { terminals } = setup({
      ...example,
      resizeTerminal: async (_sessionId, rows, columns) => {
        sizes.push([rows, columns]);
      },
    });
    await terminals.open('beispiel-1');

    terminals.fit('beispiel-1');

    expect(sizes).toEqual([[24, 80]]);
  });

  it('takes the session back and drops its screen', async () => {
    const { bridge, screens, terminals } = setup();
    await terminals.open('beispiel-1');

    await terminals.close('beispiel-1');

    expect(await stateOf(bridge, 'beispiel-1')).toBe('resting');
    expect(screens.made[0]!.disposed).toBe(true);
  });

  it('reports why a terminal could not be opened', async () => {
    const { errors, terminals } = setup();

    // Claude is working in this example session.
    await terminals.open('beispiel-2');

    expect(errors).toEqual([{ kind: 'atWork' }]);
  });
});
