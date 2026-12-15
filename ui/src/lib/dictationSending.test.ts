import { describe, expect, it } from 'vitest';
import { DictationSendingState } from './dictationSending.svelte';

describe('whether a dictation is sent at once', () => {
  it('is off until the user wants it', () => {
    expect(new DictationSendingState().atOnce).toBe(false);
  });

  it('outlives a restart, on and off', () => {
    const texts = new Map<string, string>();
    const kept = {
      read: (name: string) => texts.get(name) ?? null,
      write: (name: string, value: string) => void texts.set(name, value),
    };

    new DictationSendingState(kept).toggle();
    expect(new DictationSendingState(kept).atOnce).toBe(true);

    new DictationSendingState(kept).toggle();
    expect(new DictationSendingState(kept).atOnce).toBe(false);
  });
});
