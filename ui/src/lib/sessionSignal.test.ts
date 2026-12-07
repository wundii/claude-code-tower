import { describe, expect, it } from 'vitest';
import { createExampleBridge } from './bridge';
import type { Session } from './bridge';
import { signalOf } from './sessionSignal';

async function exampleSession(): Promise<{
  session: Session;
  task: Session['background'][number];
}> {
  const sessions = await createExampleBridge().listSessions();
  const session = sessions.find((one) => one.background.length > 0);
  const task = session?.background[0];
  if (session === undefined || task === undefined) {
    throw new Error('no example session with work in the background');
  }
  return { session, task };
}

describe('signalOf', () => {
  it('shows work in the background if the user is next and such work still runs', async () => {
    const { session, task } = await exampleSession();

    expect(signalOf({ ...session, state: 'yourTurn', background: [task] })).toBe('background');
  });

  it('shows the state of the session otherwise', async () => {
    const { session, task } = await exampleSession();

    expect(signalOf({ ...session, state: 'yourTurn', background: [] })).toBe('yourTurn');
    expect(signalOf({ ...session, state: 'working', background: [task] })).toBe('working');
    expect(signalOf({ ...session, state: 'needsYou', background: [task] })).toBe('needsYou');
  });
});
