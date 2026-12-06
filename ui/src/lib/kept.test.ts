import { describe, expect, it } from 'vitest';
import { KEEPS_NOTHING, keptIn } from './kept';

function storage(): Pick<Storage, 'getItem' | 'setItem'> & { items: Record<string, string> } {
  const items: Record<string, string> = {};
  return {
    items,
    getItem: (name) => items[name] ?? null,
    setItem: (name, value) => {
      items[name] = value;
    },
  };
}

describe('keptIn', () => {
  it('keeps a text under its name, with a prefix of its own', () => {
    const place = storage();
    const kept = keptIn(place);

    kept.write('width', '300');

    expect(kept.read('width')).toBe('300');
    expect(place.items['tower.width']).toBe('300');
  });

  it('has nothing under a name that was never written', () => {
    expect(keptIn(storage()).read('width')).toBeNull();
  });

  it('keeps nothing if the storage fails', () => {
    const kept = keptIn({
      getItem: () => {
        throw new Error('forbidden');
      },
      setItem: () => {
        throw new Error('full');
      },
    });

    kept.write('width', '300');

    expect(kept.read('width')).toBeNull();
  });
});

describe('KEEPS_NOTHING', () => {
  it('forgets what it is given', () => {
    KEEPS_NOTHING.write('width', '300');

    expect(KEEPS_NOTHING.read('width')).toBeNull();
  });
});
