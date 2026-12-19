import { describe, expect, it } from 'vitest';
import { diagramKind, mixColours, towerVariables } from './mermaid';

const TOWER: Record<string, string> = {
  '--color-surface-panel': '#150a24',
  '--color-surface-raised': '#1b0e2c',
  '--color-text-normal': '#e9defa',
  '--color-text-faint': '#8f7fae',
  '--color-signal-working': '#29d3ff',
  '--color-signal-done': '#5cf2c8',
  '--color-brand-primary': '#ff2e88',
  '--color-brand-primary-end': '#ff9a3d',
  '--color-brand-secondary': '#8a5cff',
  '--color-brand-highlight': '#ffd75e',
  '--font-text': 'Fira Sans',
};

describe('the colours of diagrams', () => {
  it('mixes a tint into a colour', () => {
    expect(mixColours('#000000', '#ffffff', 0.5)).toBe('#808080');
    expect(mixColours('#282c34', '#61afef', 0)).toBe('#282c34');
  });

  it('are those of Tower: cyan, purple and pink edges on tinted panel ground', () => {
    const colours = towerVariables((name) => TOWER[name] ?? '');

    expect(colours.background).toBe('#150a24');
    expect(colours.primaryBorderColor).toBe('#29d3ff');
    expect(colours.secondaryBorderColor).toBe('#8a5cff');
    expect(colours.tertiaryBorderColor).toBe('#ff2e88');
    expect(colours.noteBorderColor).toBe('#ffd75e');
    expect(colours.primaryTextColor).toBe('#e9defa');
    expect(colours.primaryColor).toBe(mixColours('#150a24', '#29d3ff', 0.18));
  });
});

describe('the kind of a diagram', () => {
  it('is read from its first word, after settings and comments', () => {
    expect(diagramKind('flowchart LR\n  A --> B')).toBe('flowchart');
    expect(diagramKind('graph TD\n  A --> B')).toBe('flowchart');
    expect(diagramKind('%% Ablauf\nsequenceDiagram\n  A->>B: hi')).toBe('sequence');
    expect(diagramKind('---\ntitle: Rechnung\n---\nstateDiagram-v2\n  [*] --> A')).toBe('state');
    expect(diagramKind('quadrantChart\n  x-axis A')).toBe('other');
  });
});
