import { describe, expect, it } from 'vitest';
import { MOTION_FAST, MOTION_MEDIUM, MOTION_SLOW } from '../lib/motion';
import tokens from './tokens.css?raw';

// The measures of the window come from tokens.css. These tests read the styles of every
// component and fail where one writes its own value, so that a new size cannot slip in.

const sources: Record<string, string> = {
  ...import.meta.glob<string>('../**/*.svelte', { query: '?raw', import: 'default', eager: true }),
  ...import.meta.glob<string>(['./*.css', '!./tokens.css'], {
    query: '?raw',
    import: 'default',
    eager: true,
  }),
};

interface Declaration {
  file: string;
  property: string;
  value: string;
}

/** Every declaration in the styles of every component and of the global styles. */
function declarations(): Declaration[] {
  const found: Declaration[] = [];

  for (const [file, source] of Object.entries(sources)) {
    const styles = file.endsWith('.svelte')
      ? [...source.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((match) => match[1]).join('\n')
      : source;
    const withoutComments = styles.replace(/\/\*[\s\S]*?\*\//g, '');

    for (const match of withoutComments.matchAll(/(?<![\w-])([a-z-]+)\s*:\s*([^;{}]+);/g)) {
      const [, property = '', value = ''] = match;

      found.push({ file, property, value: value.trim() });
    }
  }

  return found;
}

/** The parts of a value such as `0 var(--space-8)`; what stands in brackets stays one part. */
function parts(value: string): string[] {
  return value.match(/(?:[^\s(]+(?:\((?:[^()]|\([^()]*\))*\))?)+/g) ?? [];
}

/** The layers of a shadow: what commas separate, but not the commas inside brackets. */
function layers(value: string): string[] {
  return (value.match(/(?:[^,(]|\((?:[^()]|\([^()]*\))*\))+/g) ?? []).map((layer) => layer.trim());
}

/** The declarations of a property whose value is none of the allowed ones, as lines to read. */
function strangers(property: string, allowed: RegExp): string[] {
  return declarations()
    .filter((declaration) => declaration.property === property && !allowed.test(declaration.value))
    .map((declaration) => `${declaration.file}: ${declaration.property}: ${declaration.value}`);
}

describe('the styles of the components', () => {
  it('reads the styles at all', () => {
    expect(declarations().length).toBeGreaterThan(1000);
  });

  it('take every size of text from the tokens', () => {
    // Relative sizes stay allowed: text inside text grows with what surrounds it.
    const allowed = /^(var\(--font-size-[a-z0-9]+\)|inherit|[\d.]+em|calc\(var\(.+\))$/;

    expect(strangers('font-size', allowed)).toEqual([]);
  });

  it('take every weight of text from the tokens', () => {
    expect(strangers('font-weight', /^(var\(--font-weight-[a-z]+\)|inherit)$/)).toEqual([]);
  });

  it('set no size or weight through the shorthand', () => {
    expect(strangers('font', /^inherit$/)).toEqual([]);
  });

  it('take every corner from the tokens', () => {
    const corners = declarations().filter((declaration) =>
      /^border(-[a-z]+-[a-z]+)?-radius$/.test(declaration.property),
    );

    expect(corners.length).toBeGreaterThan(200);

    const strange = corners
      .filter((declaration) =>
        parts(declaration.value).some((part) => !/^(0|inherit|var\(--radius-[a-z]+\))$/.test(part)),
      )
      .map((declaration) => `${declaration.file}: ${declaration.property}: ${declaration.value}`);

    expect(strange).toEqual([]);
  });

  it('thin every colour out in a step of the tokens', () => {
    // A colour mixed with another colour is not meant: only how much of one shows.
    const thinned =
      /color-mix\(\s*in\s+srgb\s*,\s*[\w-]+(?:\((?:[^()]|\([^()]*\))*\))?\s+([^,]+?)\s*,\s*transparent\s*\)/g;
    const mixes = declarations().flatMap((declaration) =>
      [...declaration.value.matchAll(thinned)].map((match) => ({
        ...declaration,
        share: match[1],
      })),
    );

    expect(mixes.length).toBeGreaterThan(100);

    const strange = mixes
      .filter((mix) => !/^var\(--tint-[a-z]+\)$/.test(mix.share ?? ''))
      .map((mix) => `${mix.file}: ${mix.property}: ${mix.value}`);

    expect(strange).toEqual([]);
  });

  it('take every shadow, glow and ring from the tokens', () => {
    // A layer is a whole shadow, or a glow or a ring with its colour. What is computed stays
    // allowed, and so does the edge that marks a line: `inset 3px 0` in a colour.
    const layer =
      /^(none|var\(--shadow-[a-z]+\)|(inset )?var\(--(glow|ring)(-[a-z]+)?\) \S.*|inset \dpx 0 \S.*|.*calc\(.*)$/;
    const shadows = declarations().filter((declaration) =>
      /^(box|text)-shadow$/.test(declaration.property),
    );

    expect(shadows.length).toBeGreaterThan(50);

    const strange = shadows
      .filter((declaration) =>
        layers(declaration.value).some((part) => !layer.test(part.replace(/\s+/g, ' '))),
      )
      .map((declaration) => `${declaration.file}: ${declaration.property}: ${declaration.value}`);

    expect(strange).toEqual([]);
  });

  it('take every duration and curve of motion from the tokens', () => {
    // After the duration a delay may follow as it is. Loops longer than three seconds keep
    // their own time; `linear` turns and runs, `ease-in-out` goes back and forth.
    const time = /^-?\d*\.?\d+m?s$/;
    const long = /^(\d{2,}s|[3-9]s)$/;
    const own = /^(ease|ease-out|ease-in|cubic-bezier\(.*)$/;
    const strange: string[] = [];

    for (const declaration of declarations()) {
      const line = `${declaration.file}: ${declaration.property}: ${declaration.value}`;

      if (/^(transition|animation)-duration$/.test(declaration.property)) {
        if (!/^var\(--motion-[a-z]+\)$/.test(declaration.value)) strange.push(line);
      }
      if (!/^(transition|animation)$/.test(declaration.property)) continue;

      for (const layer of layers(declaration.value.replace(/\s*!important$/, ''))) {
        if (layer === 'none') continue;

        const words = parts(layer);
        const duration = words.find((word) => time.test(word) || /^var\(--motion-/.test(word));
        const moves = declaration.property === 'transition';

        if (duration && time.test(duration) && !long.test(duration) && parseFloat(duration) !== 0) {
          strange.push(line);
        } else if (
          words.some((word) => own.test(word)) ||
          (moves && words.includes('ease-in-out'))
        ) {
          strange.push(line);
        } else if (moves && !words.some((word) => word === 'var(--ease)' || word === 'linear')) {
          strange.push(line);
        }
      }
    }

    expect(strange).toEqual([]);
  });

  it('has the same durations for code as for styles', () => {
    const inStyles = (name: string) =>
      Number(new RegExp(`--motion-${name}: (\\d+)ms`).exec(tokens)?.[1]);

    expect(inStyles('fast')).toBe(MOTION_FAST);
    expect(inStyles('medium')).toBe(MOTION_MEDIUM);
    expect(inStyles('slow')).toBe(MOTION_SLOW);
  });

  it('take every layer over the window from the tokens', () => {
    // Up to 5 a component puts its own parts in order.
    const allowed = /^(-?[0-5]|auto|var\(--layer-[a-z]+\)|calc\(var\(--layer-[a-z]+\) [+-] \d\))$/;

    expect(strangers('z-index', allowed)).toEqual([]);
  });

  it('take every paleness from the tokens', () => {
    expect(strangers('opacity', /^(0|1|inherit|var\(--[a-z-]+\))$/)).toEqual([]);
  });

  it('take every distance from the tokens', () => {
    // Besides the steps: nothing, a hairline, what is computed, and from 40px on the room
    // that is kept for one certain thing, such as a column beside the text.
    const step = /^(0|1px|auto|inherit|var\(--[a-z0-9-]+\)|calc\(.+\)|([4-9]\d|\d{3,})px)$/;
    const pulled = /^-\d+px$/;
    const sides = '(-(top|right|bottom|left|inline|block)(-(start|end))?)?';
    const distances = declarations().filter((declaration) =>
      new RegExp(`^((padding|margin)${sides}|gap|row-gap|column-gap)$`).test(declaration.property),
    );

    expect(distances.length).toBeGreaterThan(500);

    const strange = distances
      .filter((declaration) =>
        parts(declaration.value).some(
          (part) =>
            // A margin may pull something over an edge; padding and gap never do.
            !step.test(part) && !(declaration.property.startsWith('margin') && pulled.test(part)),
        ),
      )
      .map((declaration) => `${declaration.file}: ${declaration.property}: ${declaration.value}`);

    expect(strange).toEqual([]);
  });
});
