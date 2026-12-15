import { describe, expect, it } from 'vitest';
import { createExampleBridge } from './bridge';
import { applyTheme, themeVariables } from './theme';

describe('themeVariables', () => {
  it('names a variable after group and colour', async () => {
    const { theme } = await createExampleBridge().loadAppShell();

    const variables = themeVariables(theme);

    expect(variables['--color-surface-ink']).toBe(theme.colors.surface.ink);
    expect(variables['--color-text-muted']).toBe(theme.colors.text.muted);
  });

  it('writes names of several words with hyphens', async () => {
    const { theme } = await createExampleBridge().loadAppShell();

    const variables = themeVariables(theme);

    expect(variables['--color-surface-line-strong']).toBe(theme.colors.surface.line_strong);
    expect(variables['--color-signal-needs-you']).toBe(theme.colors.signal.needs_you);
  });

  it('has one variable for every colour of the theme', async () => {
    const { theme } = await createExampleBridge().loadAppShell();
    const colors = Object.values(theme.colors).flatMap((group) => Object.values(group));

    expect(Object.keys(themeVariables(theme))).toHaveLength(colors.length);
  });
});

/** How well a colour is read on another one, from 1 to 21 (WCAG). */
function contrast(one: string, other: string): number {
  const light = (color: string) => {
    const [red, green, blue] = [1, 3, 5]
      .map((at) => parseInt(color.slice(at, at + 2), 16) / 255)
      .map((part) => (part <= 0.03928 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4));
    return 0.2126 * red! + 0.7152 * green! + 0.0722 * blue!;
  };
  const [dark, bright] = [light(one), light(other)].sort((a, b) => a - b);

  return (bright! + 0.05) / (dark! + 0.05);
}

describe('the colours of a diff', () => {
  it('leave code and what changed in it readable', async () => {
    const { colors } = (await createExampleBridge().loadAppShell()).theme;
    const { keyword, string, number, variable, text } = colors.editor;
    const code = [keyword, string, number, variable, text, colors.editor.function];

    for (const line of [colors.diff.added, colors.diff.removed]) {
      for (const color of code) expect(contrast(color, line)).toBeGreaterThan(4.2);
    }
    for (const part of [colors.diff.added_part, colors.diff.removed_part]) {
      expect(contrast(colors.text.strong, part)).toBeGreaterThan(6);
    }
  });
});

describe('applyTheme', () => {
  it('sets the variables and the theme id on the element', async () => {
    const { theme } = await createExampleBridge().loadAppShell();
    const element = document.createElement('div');

    applyTheme(element, theme);

    expect(element.style.getPropertyValue('--color-surface-ink')).toBe(theme.colors.surface.ink);
    expect(element.dataset.theme).toBe('default');
  });
});
