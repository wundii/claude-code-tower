// Turns a text key into the wording the core sent. No component contains a text itself
// (Coding Guidelines, rule O5).

import type { TextKey, Texts } from './bridge';

/** Gives the wording of a text, with every `{name}` replaced by the value given for `name`. */
export type Translate = (key: TextKey, values?: Record<string, string>) => string;

export function createTranslate(texts: Texts): Translate {
  return (key, values = {}) => {
    // A missing wording shows as its key, so the gap is visible.
    let text: string = texts[key] ?? key;

    for (const [name, value] of Object.entries(values)) {
      text = text.replaceAll(`{${name}}`, value);
    }

    return text;
  };
}
