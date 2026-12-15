import { describe, expect, it } from 'vitest';
import { bashChangesSwitch, KeptSwitch } from './keptSwitch.svelte';

function remembering() {
  const texts = new Map<string, string>();
  return {
    read: (name: string) => texts.get(name) ?? null,
    write: (name: string, value: string) => void texts.set(name, value),
  };
}

describe('a switch that is kept', () => {
  it('stands as usual until the user chooses', () => {
    expect(new KeptSwitch('a', true).on).toBe(true);
    expect(new KeptSwitch('a', false).on).toBe(false);
  });

  it('outlives a restart, also against what is usual', () => {
    const kept = remembering();

    new KeptSwitch('a', true, kept).toggle();
    expect(new KeptSwitch('a', true, kept).on).toBe(false);

    new KeptSwitch('a', true, kept).toggle();
    expect(new KeptSwitch('a', true, kept).on).toBe(true);
  });

  it('shows what Bash changed unless the user does not want it', () => {
    expect(bashChangesSwitch().on).toBe(true);
  });
});
