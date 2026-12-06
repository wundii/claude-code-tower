import { describe, expect, it } from 'vitest';
import { createExampleBridge } from './bridge';
import { createTranslate } from './i18n';
import { usageErrorText } from './usageErrors';

const t = createTranslate((await createExampleBridge().loadAppShell()).texts);

describe('usageErrorText', () => {
  it('names the account and why Claude Code could not be asked', () => {
    const text = usageErrorText(t, 'arbeit', { kind: 'notAsked', reason: 'claude not found' });

    expect(text).toContain('arbeit');
    expect(text).toContain('claude not found');
  });

  it('has a wording of its own for each reason', () => {
    const texts = [
      usageErrorText(t, 'main', { kind: 'notAsked', reason: 'x' }),
      usageErrorText(t, 'main', { kind: 'notUnderstood' }),
      usageErrorText(t, 'main', { kind: 'unknownAccount' }),
    ];

    expect(new Set(texts).size).toBe(3);
    expect(texts.every((text) => text.includes('main'))).toBe(true);
  });
});
