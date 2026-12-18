// Emoji in the texts of a merge request: the short names GitLab and GitHub know (`:tada:`),
// for the suggestions while typing, the picker at a field and for showing a text in which
// someone wrote the short name instead of the emoji. Only a choice that is used in reviews,
// not every emoji there is; a short name that is not here stays text.

export interface Emoji {
  /** The short name, without colons, as GitLab and GitHub write it. */
  name: string;
  /** Other short names for the same emoji. */
  others: string[];
  char: string;
  /** Words to find it by, also German ones. */
  words: string[];
}

// [names separated by |, emoji, words …], in the order the picker shows them.
const TABLE: [string, string, ...string[]][] = [
  ['thumbsup|+1', '👍', 'daumen', 'gut', 'ok', 'like'],
  ['thumbsdown|-1', '👎', 'daumen', 'schlecht'],
  ['white_check_mark', '✅', 'haken', 'erledigt', 'done', 'check'],
  ['heavy_check_mark', '✔️', 'haken', 'check'],
  ['x', '❌', 'kreuz', 'nein', 'falsch'],
  ['tada', '🎉', 'party', 'feiern', 'konfetti'],
  ['rocket', '🚀', 'rakete', 'start', 'ship'],
  ['fire', '🔥', 'feuer', 'heiß'],
  ['eyes', '👀', 'augen', 'schauen', 'look'],
  ['heart', '❤️', 'herz', 'liebe', 'love'],
  ['clap', '👏', 'klatschen', 'applaus'],
  ['pray', '🙏', 'danke', 'bitte', 'thanks'],
  ['ok_hand', '👌', 'ok', 'perfekt'],
  ['raised_hands', '🙌', 'hände', 'hurra'],
  ['muscle', '💪', 'stark', 'kraft'],
  ['wave', '👋', 'winken', 'hallo', 'hi'],
  ['point_right', '👉', 'zeigen', 'rechts'],
  ['point_up', '☝️', 'zeigen', 'oben'],
  ['100', '💯', 'hundert', 'voll'],
  ['sparkles', '✨', 'glitzer', 'neu'],
  ['star', '⭐', 'stern'],
  ['trophy', '🏆', 'pokal', 'sieg'],
  ['smile', '😄', 'lachen', 'freude'],
  ['smiley', '😃', 'lachen', 'freude'],
  ['grinning', '😀', 'grinsen'],
  ['grin', '😁', 'grinsen'],
  ['joy', '😂', 'lachen', 'tränen'],
  ['rofl', '🤣', 'lachen', 'boden'],
  ['laughing', '😆', 'lachen'],
  ['sweat_smile', '😅', 'puh', 'schweiß'],
  ['slight_smile|slightly_smiling_face', '🙂', 'lächeln'],
  ['wink', '😉', 'zwinkern'],
  ['blush', '😊', 'erröten', 'freundlich'],
  ['innocent', '😇', 'unschuldig', 'engel'],
  ['heart_eyes', '😍', 'verliebt'],
  ['sunglasses', '😎', 'cool', 'sonnenbrille'],
  ['nerd_face', '🤓', 'nerd', 'brille'],
  ['thinking|thinking_face', '🤔', 'denken', 'hmm'],
  ['upside_down|upside_down_face', '🙃', 'kopfüber'],
  ['roll_eyes|face_with_rolling_eyes', '🙄', 'augenrollen'],
  ['neutral_face', '😐', 'neutral'],
  ['expressionless', '😑', 'ausdruckslos'],
  ['grimacing', '😬', 'autsch', 'grimasse'],
  ['confused', '😕', 'verwirrt'],
  ['worried', '😟', 'sorge'],
  ['open_mouth', '😮', 'staunen', 'oh'],
  ['astonished', '😲', 'erstaunt'],
  ['flushed', '😳', 'peinlich'],
  ['scream', '😱', 'schrei', 'angst'],
  ['cry', '😢', 'weinen', 'traurig'],
  ['sob', '😭', 'weinen', 'heulen'],
  ['disappointed', '😞', 'enttäuscht'],
  ['rage', '😡', 'wut', 'wütend'],
  ['exploding_head', '🤯', 'kopf', 'explodiert', 'wow'],
  ['partying_face', '🥳', 'party', 'feiern'],
  ['face_palm|facepalm', '🤦', 'kopf', 'hand'],
  ['shrug', '🤷', 'achselzucken', 'egal'],
  ['see_no_evil', '🙈', 'affe', 'nicht', 'sehen'],
  ['sleeping', '😴', 'schlafen', 'müde'],
  ['zzz', '💤', 'schlafen'],
  ['skull', '💀', 'totenkopf', 'tot'],
  ['ghost', '👻', 'geist'],
  ['robot', '🤖', 'roboter', 'bot'],
  ['poop|hankey', '💩', 'mist'],
  ['bug', '🐛', 'käfer', 'fehler'],
  ['beetle|lady_beetle', '🐞', 'käfer', 'fehler'],
  ['unicorn', '🦄', 'einhorn'],
  ['boom', '💥', 'knall', 'explosion'],
  ['zap', '⚡', 'blitz', 'schnell'],
  ['bulb', '💡', 'idee', 'lampe'],
  ['warning', '⚠️', 'warnung', 'achtung'],
  ['no_entry', '⛔', 'verboten', 'stopp'],
  ['stop_sign', '🛑', 'stopp', 'halt'],
  ['question', '❓', 'frage'],
  ['exclamation', '❗', 'ausrufezeichen', 'wichtig'],
  ['construction', '🚧', 'baustelle', 'wip'],
  ['recycle', '♻️', 'recyceln', 'refactor'],
  ['wrench', '🔧', 'schraubenschlüssel', 'werkzeug'],
  ['hammer', '🔨', 'hammer', 'werkzeug'],
  ['hammer_and_wrench', '🛠️', 'werkzeug'],
  ['gear', '⚙️', 'zahnrad', 'einstellungen'],
  ['package', '📦', 'paket'],
  ['lock', '🔒', 'schloss', 'sicher'],
  ['key', '🔑', 'schlüssel'],
  ['link', '🔗', 'verweis'],
  ['mag', '🔍', 'lupe', 'suchen'],
  ['memo', '📝', 'notiz', 'schreiben'],
  ['pencil2', '✏️', 'stift', 'bearbeiten'],
  ['books', '📚', 'bücher', 'doku'],
  ['art', '🎨', 'kunst', 'design', 'stil'],
  ['lipstick', '💄', 'ui', 'stil'],
  ['chart_with_upwards_trend', '📈', 'aufwärts', 'besser'],
  ['chart_with_downwards_trend', '📉', 'abwärts', 'schlechter'],
  ['hourglass', '⌛', 'sanduhr', 'warten'],
  ['alarm_clock', '⏰', 'wecker', 'zeit'],
  ['calendar', '📅', 'kalender', 'datum'],
  ['coffee', '☕', 'kaffee', 'pause'],
  ['beer', '🍺', 'bier', 'feierabend'],
  ['pizza', '🍕', 'pizza'],
  ['cake', '🍰', 'kuchen'],
  ['checkered_flag', '🏁', 'ziel', 'flagge'],
  ['dart', '🎯', 'ziel', 'treffer'],
  ['heavy_plus_sign', '➕', 'plus'],
  ['heavy_minus_sign', '➖', 'minus'],
  ['arrow_right', '➡️', 'pfeil', 'rechts'],
  ['arrow_up', '⬆️', 'pfeil', 'oben'],
  ['arrow_down', '⬇️', 'pfeil', 'unten'],
  ['new', '🆕', 'neu'],
  ['broken_heart', '💔', 'herz', 'gebrochen'],
  ['green_heart', '💚', 'herz', 'grün'],
  ['blue_heart', '💙', 'herz', 'blau'],
  ['purple_heart', '💜', 'herz', 'lila'],
];

export const EMOJI: Emoji[] = TABLE.map(([names, char, ...words]) => {
  const [name = '', ...others] = names.split('|');
  return { name, others, char, words };
});

const BY_NAME = new Map(
  EMOJI.flatMap((emoji) => [emoji.name, ...emoji.others].map((name) => [name, emoji.char])),
);

/** The emoji whose name or one of whose words begins with `query`: names, other names, words. */
export function findEmoji(query: string, most = Infinity): Emoji[] {
  const wanted = query.toLowerCase();
  if (wanted === '') return EMOJI.slice(0, most);

  const byName = EMOJI.filter((emoji) => emoji.name.startsWith(wanted));
  const byOther = EMOJI.filter(
    (emoji) => !byName.includes(emoji) && emoji.others.some((name) => name.startsWith(wanted)),
  );
  const byWord = EMOJI.filter(
    (emoji) =>
      !byName.includes(emoji) &&
      !byOther.includes(emoji) &&
      (emoji.name.includes(wanted) || emoji.words.some((word) => word.startsWith(wanted))),
  );

  return [...byName, ...byOther, ...byWord].slice(0, most);
}

/** A short name between colons, not glued to a word before it. */
const SHORT_NAME = /(^|[^\w:]):([a-z0-9_+-]+):/g;

/** The text with every known short name (`:tada:`) as its emoji; unknown ones stay. */
export function withEmoji(text: string): string {
  if (!text.includes(':')) return text;

  return text.replace(SHORT_NAME, (whole, before: string, name: string) => {
    const char = BY_NAME.get(name);
    return char === undefined ? whole : before + char;
  });
}

/**
 * The short name the user is typing right before the caret: a colon at the start or after a
 * space, then at least two letters. `null` while there is none.
 */
export function typedShortName(
  text: string,
  caret: number,
): { start: number; query: string } | null {
  const query = /(?:^|\s):([a-z0-9_+-]{2,})$/i.exec(text.slice(0, caret))?.[1];
  if (query === undefined) return null;

  return { start: caret - query.length - 1, query };
}
