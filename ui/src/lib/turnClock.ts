// Since when a turn runs, read from the conversation, and how a clock writes that.

import type { Entry } from './bridge';

/** When the turn began: when the user's last message was sent. `null` if that is not known. */
export function turnStartSeconds(conversation: Entry[]): number | null {
  for (let index = conversation.length - 1; index >= 0; index -= 1) {
    const entry = conversation[index]!;
    if (entry.kind === 'user') return entry.sentSeconds ?? null;
  }

  return null;
}

/** A length of time as a clock shows it: `0:07`, `12:30`, `1:02:03`. */
export function clockText(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const two = (value: number) => `${value}`.padStart(2, '0');

  return hours > 0
    ? `${hours}:${two(minutes)}:${two(whole % 60)}`
    : `${minutes}:${two(whole % 60)}`;
}

/** A count in short, as the terminal writes it: `870`, `2,3k`, `1,2M`. */
export function shortCount(count: number, locale: string): string {
  const [divisor, unit] =
    count >= 1_000_000 ? [1_000_000, 'M'] : count >= 1000 ? [1000, 'k'] : [1, ''];
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: divisor === 1 ? 0 : 1 });

  return `${number.format(count / divisor)}${unit}`;
}
