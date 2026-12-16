// How large a file is, in the unit people read it in.

import type { Locale } from './bridge';

const BYTES_PER_KILOBYTE = 1000;
const BYTES_PER_MEGABYTE = 1_000_000;

export function byteSize(bytes: number, locale: Locale): string {
  const [unit, amount] =
    bytes >= BYTES_PER_MEGABYTE
      ? ['megabyte', bytes / BYTES_PER_MEGABYTE]
      : bytes >= BYTES_PER_KILOBYTE
        ? ['kilobyte', bytes / BYTES_PER_KILOBYTE]
        : ['byte', bytes];

  return new Intl.NumberFormat(locale, {
    style: 'unit',
    unit,
    maximumFractionDigits: 1,
  }).format(amount);
}
