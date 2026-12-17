import { describe, expect, it } from 'vitest';
import { allFileIconNames, fileIconName, fileIconUrl, hasFileIcon, NEUTRAL_ICON } from './fileIcon';

describe('fileIconName', () => {
  it('knows a file by its whole name first, whatever its letters', () => {
    expect(fileIconName('Cargo.toml')).toBe('cargo');
    expect(fileIconName('Makefile')).toBe('makefile');
    expect(fileIconName('README.md')).toBe('readme');
    expect(fileIconName('.gitignore')).toBe('gitignore');
  });

  it('takes the longest ending it knows', () => {
    expect(fileIconName('limits.test.ts')).toBe('testts');
    expect(fileIconName('bindings.d.ts')).toBe('dts');
    expect(fileIconName('usage.ts')).toBe('typeScript');
    expect(fileIconName('App.SVELTE')).toBe('svelte');
    expect(fileIconName('backup.tar.gz')).toBe('archive');
  });

  it('counts every .env file as one', () => {
    expect(fileIconName('.env')).toBe('envs');
    expect(fileIconName('.env.local')).toBe('envs');
  });

  it('gives what it does not know the neutral icon', () => {
    expect(fileIconName('notes')).toBe(NEUTRAL_ICON);
    expect(fileIconName('data.unknown')).toBe(NEUTRAL_ICON);
    // A dot at the start hides a file; it does not begin an ending.
    expect(fileIconName('.rs')).toBe(NEUTRAL_ICON);
  });
});

describe('the icons', () => {
  it('are all there that the table names', () => {
    const missing = allFileIconNames().filter((name) => !hasFileIcon(name));

    expect(missing).toEqual([]);
  });

  it('are found for a file', () => {
    expect(fileIconUrl('main.rs')).not.toBe(fileIconUrl('notes'));
    expect(fileIconUrl('notes')).not.toBe('');
  });
});
