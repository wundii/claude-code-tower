// What the UI keeps for itself across restarts: only things of the display, such as the
// width of the side bar or a text that is not sent yet. All else is kept by the core.

/** A place to keep small texts under a name. */
export interface Kept {
  read(name: string): string | null;
  write(name: string, value: string): void;
}

/** Keeps nothing: for tests and where there is no storage. */
export const KEEPS_NOTHING: Kept = { read: () => null, write: () => {} };

/** Keeps the texts in the storage of the window. A storage that fails keeps nothing. */
export function keptIn(storage: Pick<Storage, 'getItem' | 'setItem'>, prefix = 'tower.'): Kept {
  return {
    read(name) {
      try {
        return storage.getItem(prefix + name);
      } catch {
        return null;
      }
    },
    write(name, value) {
      try {
        storage.setItem(prefix + name, value);
      } catch {
        // A full or forbidden storage only means that nothing is kept.
      }
    },
  };
}
