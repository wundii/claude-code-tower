import { describe, expect, it } from 'vitest';
import { createExampleBridge, type PermissionMode } from './bridge';
import { createTranslate } from './i18n';
import { modeName } from './permissionMode';

const shell = await createExampleBridge().loadAppShell();
const t = createTranslate(shell.texts);

describe('modeName', () => {
  it('names every mode in the language of the user', () => {
    const modes: PermissionMode[] = [
      'default',
      'acceptEdits',
      'plan',
      'auto',
      'dontAsk',
      'bypassPermissions',
    ];

    const names = modes.map((mode) => modeName(mode, t));

    expect(names).toEqual([
      t('console.mode.default'),
      t('console.mode.accept_edits'),
      t('console.mode.plan'),
      t('console.mode.auto'),
      t('console.mode.dont_ask'),
      t('console.mode.bypass_permissions'),
    ]);
    expect(new Set(names).size).toBe(modes.length);
  });
});
