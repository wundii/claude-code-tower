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

describe('applyTheme', () => {
  it('sets the variables and the theme id on the element', async () => {
    const { theme } = await createExampleBridge().loadAppShell();
    const element = document.createElement('div');

    applyTheme(element, theme);

    expect(element.style.getPropertyValue('--color-surface-ink')).toBe(theme.colors.surface.ink);
    expect(element.dataset.theme).toBe('default');
  });
});
