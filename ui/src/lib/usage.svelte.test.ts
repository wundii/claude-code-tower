import { describe, expect, it } from 'vitest';
import { createExampleBridge, type AccountUsage, type Bridge, type UsageError } from './bridge';
import { UsageState } from './usage.svelte';

function account(name: string, usedPercent: number): AccountUsage {
  return { account: name, fiveHour: { usedPercent, resetsAtSeconds: 100 }, sevenDay: null };
}

/** A bridge whose usage events the test sends itself. */
function bridgeWithEvents(): { bridge: Bridge; send: (usage: AccountUsage) => void } {
  let listener: (usage: AccountUsage) => void = () => {};
  const bridge: Bridge = {
    ...createExampleBridge(),
    loadUsage: async () => [account('main', 10)],
    onUsageChanged: (added) => (listener = added),
  };

  return { bridge, send: (usage) => listener(usage) };
}

describe('UsageState', () => {
  it('reads the usage from the core', async () => {
    const usage = new UsageState(createExampleBridge());

    await usage.load();

    expect(usage.accounts.map((entry) => entry.account)).toEqual(['main']);
  });

  it('replaces an account when Claude Code reports its usage anew', async () => {
    const { bridge, send } = bridgeWithEvents();
    const usage = new UsageState(bridge);
    await usage.load();

    send(account('main', 55));

    expect(usage.accounts).toEqual([account('main', 55)]);
  });

  it('adds an account it did not know', async () => {
    const { bridge, send } = bridgeWithEvents();
    const usage = new UsageState(bridge);
    await usage.load();

    send(account('work', 20));

    expect(usage.accounts.map((entry) => entry.account)).toEqual(['main', 'work']);
  });
});

/** A bridge whose answers to "refresh" the test gives itself, one per call. */
function bridgeThatIsAsked() {
  const asked: string[] = [];
  const waiting: { resolve: (usage: AccountUsage) => void; reject: (error: unknown) => void }[] =
    [];
  const bridge: Bridge = {
    ...createExampleBridge(),
    loadUsage: async () => [account('main', 10)],
    refreshUsage: (name) => {
      asked.push(name);
      return new Promise((resolve, reject) => waiting.push({ resolve, reject }));
    },
  };

  return { bridge, asked, waiting };
}

describe('UsageState, asked for the usage as it is now', () => {
  it('takes the answer of the core for the account', async () => {
    const { bridge, asked, waiting } = bridgeThatIsAsked();
    const usage = new UsageState(bridge);
    await usage.load();

    const done = usage.refresh('main');
    waiting[0]!.resolve(account('main', 64));
    await done;

    expect(asked).toEqual(['main']);
    expect(usage.accounts).toEqual([account('main', 64)]);
  });

  it('shows an account it did not know before', async () => {
    const { bridge, waiting } = bridgeThatIsAsked();
    const usage = new UsageState(bridge);

    const done = usage.refresh('work');
    waiting[0]!.resolve(account('work', 20));
    await done;

    expect(usage.accounts).toEqual([account('work', 20)]);
  });

  it('says which account is being asked for until the answer is here', async () => {
    const { bridge, waiting } = bridgeThatIsAsked();
    const usage = new UsageState(bridge);

    const done = usage.refresh('main');
    expect(usage.refreshing).toEqual(['main']);
    waiting[0]!.resolve(account('main', 64));
    await done;

    expect(usage.refreshing).toEqual([]);
  });

  it('does not ask again while the answer is on its way', async () => {
    const { bridge, asked, waiting } = bridgeThatIsAsked();
    const usage = new UsageState(bridge);

    const first = usage.refresh('main');
    await usage.refresh('main');
    waiting[0]!.resolve(account('main', 64));
    await first;

    expect(asked).toEqual(['main']);
  });

  it('asks for another account meanwhile, and again once the answer is here', async () => {
    const { bridge, asked, waiting } = bridgeThatIsAsked();
    const usage = new UsageState(bridge);

    const main = usage.refresh('main');
    const work = usage.refresh('work');
    expect(usage.refreshing).toEqual(['main', 'work']);
    waiting[0]!.resolve(account('main', 64));
    waiting[1]!.resolve(account('work', 20));
    await Promise.all([main, work]);
    const again = usage.refresh('main');
    waiting[2]!.resolve(account('main', 65));
    await again;

    expect(asked).toEqual(['main', 'work', 'main']);
  });

  it('reports why the core could not ask, and keeps what it knew', async () => {
    const { bridge, waiting } = bridgeThatIsAsked();
    const reported: [string, UsageError][] = [];
    const usage = new UsageState(bridge, (name, error) => reported.push([name, error]));
    await usage.load();

    const done = usage.refresh('main');
    waiting[0]!.reject({ kind: 'notUnderstood' });
    await done;

    expect(reported).toEqual([['main', { kind: 'notUnderstood' }]]);
    expect(usage.accounts).toEqual([account('main', 10)]);
    expect(usage.refreshing).toEqual([]);
  });

  it('counts an unexpected failure as "could not be asked"', async () => {
    const { bridge, waiting } = bridgeThatIsAsked();
    const reported: [string, UsageError][] = [];
    const usage = new UsageState(bridge, (name, error) => reported.push([name, error]));

    const done = usage.refresh('main');
    waiting[0]!.reject('no window');
    await done;

    expect(reported).toEqual([['main', { kind: 'notAsked', reason: 'no window' }]]);
  });

  it('asks for every account Tower knows when nothing is known yet', async () => {
    const { bridge, asked, waiting } = bridgeThatIsAsked();
    await bridge.addAccount('arbeit', '/home/beispiel/.claude-arbeit');
    const usage = new UsageState(bridge);

    const done = usage.refreshAll();
    await Promise.resolve();
    waiting.forEach((answer, index) => answer.resolve(account(asked[index]!, 5)));
    await done;

    expect(asked).toEqual(['main', 'arbeit']);
    expect(usage.accounts.map((entry) => entry.account)).toEqual(['main', 'arbeit']);
  });
});
