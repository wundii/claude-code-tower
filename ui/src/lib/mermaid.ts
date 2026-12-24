// Draws Mermaid diagrams. The library is large, so it is loaded the first time a diagram is
// shown. A diagram may use no links to other sites and runs no script (`stricter`); its
// colours are Tower's own.

import type { Mermaid } from 'mermaid';

/** The event a drawn diagram sends up, so that a view at its end can stay there. */
export const DRAWN_EVENT = 'tower-diagram-drawn';

/** A drawn diagram and the size Mermaid gave it, in pixels. */
export interface Diagram {
  svg: string;
  width: number;
  height: number;
  /** For a drawing: the SVG as an image shows it. It is foreign, so it is never set into the page. */
  picture?: string;
}

let loaded: Promise<Mermaid> | null = null;
let drawn = 0;

/** The value of a colour of Tower's theme. */
function colour(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/** `#rrggbb` as its three parts; anything else as black. */
function parts(hex: string): [number, number, number] {
  const found = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!found) return [0, 0, 0];
  return [parseInt(found[1]!, 16), parseInt(found[2]!, 16), parseInt(found[3]!, 16)];
}

/** `share` of `tint` laid over `base`, as `#rrggbb`. */
export function mixColours(base: string, tint: string, share: number): string {
  const [a, b] = [parts(base), parts(tint)];
  return `#${a
    .map((part, index) => Math.round(part + (b[index]! - part) * share))
    .map((part) => part.toString(16).padStart(2, '0'))
    .join('')}`;
}

/** Mermaid's theme variables in Tower's colours: dark panel, neon edges. */
export function towerVariables(colourOf: (name: string) => string): Record<string, string> {
  const background = colourOf('--color-surface-panel');
  const text = colourOf('--color-text-normal');
  const cyan = colourOf('--color-signal-working');
  const purple = colourOf('--color-brand-secondary');
  const pink = colourOf('--color-brand-primary');
  const green = colourOf('--color-signal-done');
  const yellow = colourOf('--color-brand-highlight');
  const orange = colourOf('--color-brand-primary-end');
  const grey = colourOf('--color-text-faint');
  const tinted = (tint: string) => mixColours(background, tint, 0.18);
  const palette = [cyan, pink, purple, green, yellow, orange];
  const scale = Object.fromEntries(
    Array.from({ length: 12 }, (_, index) => palette[index % palette.length]!).flatMap(
      (shade, index) => [
        [`cScale${index}`, tinted(shade)],
        [`cScalePeer${index}`, shade],
        [`cScaleLabel${index}`, text],
        [`pie${index + 1}`, shade],
      ],
    ),
  );
  const git = Object.fromEntries(
    Array.from({ length: 8 }, (_, index) => [`git${index}`, palette[index % palette.length]!]),
  );

  return {
    background,
    fontFamily: colourOf('--font-text'),
    textColor: text,
    titleColor: text,
    nodeTextColor: text,
    primaryColor: tinted(cyan),
    primaryBorderColor: cyan,
    primaryTextColor: text,
    secondaryColor: tinted(purple),
    secondaryBorderColor: purple,
    secondaryTextColor: text,
    tertiaryColor: tinted(pink),
    tertiaryBorderColor: pink,
    tertiaryTextColor: text,
    lineColor: grey,
    edgeLabelBackground: background,
    clusterBkg: colourOf('--color-surface-raised'),
    clusterBorder: purple,
    noteBkgColor: tinted(yellow),
    noteBorderColor: yellow,
    noteTextColor: text,
    actorBkg: tinted(cyan),
    actorBorder: cyan,
    actorTextColor: text,
    actorLineColor: grey,
    signalColor: text,
    signalTextColor: text,
    labelBoxBkgColor: tinted(purple),
    labelBoxBorderColor: purple,
    labelTextColor: text,
    loopTextColor: text,
    activationBkgColor: tinted(cyan),
    activationBorderColor: cyan,
    sequenceNumberColor: background,
    pieStrokeColor: background,
    pieTitleTextColor: text,
    pieSectionTextColor: background,
    pieLegendTextColor: text,
    ...scale,
    ...git,
  };
}

/** The diagram the code describes. Fails with Mermaid's error if it cannot be drawn. */
export async function drawMermaid(code: string): Promise<Diagram> {
  loaded ??= import('mermaid').then((module) => module.default);
  const mermaid = await loaded;
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'stricter',
    theme: 'base',
    darkMode: true,
    fontFamily: colour('--font-text'),
    themeVariables: towerVariables(colour),
  });
  drawn += 1;
  const { svg, width, height } = await mermaid.render(`tower-mermaid-${drawn}`, code);
  return { svg, width, height };
}

/** The kinds of diagrams Tower names, by the word Mermaid's code starts with. */
const KINDS: [RegExp, DiagramKind][] = [
  [/^(flowchart|graph)\b/, 'flowchart'],
  [/^sequenceDiagram\b/, 'sequence'],
  [/^classDiagram\b/, 'class'],
  [/^stateDiagram\b/, 'state'],
  [/^erDiagram\b/, 'er'],
  [/^gantt\b/, 'gantt'],
  [/^pie\b/, 'pie'],
  [/^mindmap\b/, 'mindmap'],
  [/^timeline\b/, 'timeline'],
  [/^gitGraph\b/, 'git'],
  [/^journey\b/, 'journey'],
];

export type DiagramKind =
  | 'flowchart'
  | 'sequence'
  | 'class'
  | 'state'
  | 'er'
  | 'gantt'
  | 'pie'
  | 'mindmap'
  | 'timeline'
  | 'git'
  | 'journey'
  | 'other';

/** What kind of diagram the code describes, by its first word after settings and comments. */
export function diagramKind(code: string): DiagramKind {
  const lines = code.split('\n').map((line) => line.trim());
  let at = 0;
  // Settings in front, between two `---`.
  if (lines[0] === '---') {
    const end = lines.indexOf('---', 1);
    at = end === -1 ? lines.length : end + 1;
  }
  const first = lines.slice(at).find((line) => line !== '' && !line.startsWith('%%')) ?? '';
  return KINDS.find(([word]) => word.test(first))?.[1] ?? 'other';
}
