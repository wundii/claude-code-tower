import { describe, expect, it } from 'vitest';
import type { Texts } from './bridge';
import { createTranslate } from './i18n';

const texts = {
  'app.name': 'Tower',
  'app.version': 'Version {version} ({version})',
} as Texts;

describe('createTranslate', () => {
  it('gives the wording of a key', () => {
    const t = createTranslate(texts);

    expect(t('app.name')).toBe('Tower');
  });

  it('replaces every occurrence of a placeholder', () => {
    const t = createTranslate(texts);

    expect(t('app.version', { version: '1.2.3' })).toBe('Version 1.2.3 (1.2.3)');
  });

  it('leaves a placeholder without a value as it is', () => {
    const t = createTranslate(texts);

    expect(t('app.version')).toBe('Version {version} ({version})');
  });

  it('shows the key if the wording is missing', () => {
    const t = createTranslate(texts);

    expect(t('projects.title')).toBe('projects.title');
  });
});
