// Turns the theme's values into CSS variables (ADR 0010). No component contains a colour
// value itself; styles use the variables.

import type { Theme } from './bridge';

const PREFIX = '--color';

function kebabCase(name: string): string {
  return name.replaceAll('_', '-');
}

/** One CSS variable per colour: `colors.surface.line_strong` becomes `--color-surface-line-strong`. */
export function themeVariables(theme: Theme): Record<string, string> {
  const variables: Record<string, string> = {};

  for (const [group, colors] of Object.entries(theme.colors)) {
    for (const [name, value] of Object.entries(colors)) {
      variables[`${PREFIX}-${kebabCase(group)}-${kebabCase(name)}`] = value;
    }
  }

  return variables;
}

/** Sets the theme's variables on an element, usually the document's root. */
export function applyTheme(element: HTMLElement, theme: Theme): void {
  for (const [name, value] of Object.entries(themeVariables(theme))) {
    element.style.setProperty(name, value);
  }

  element.dataset.theme = theme.id;
}
