// What the dialog of the context shows and how the user left it (spec 0040): kept apart from
// the dialog, so it comes again unchanged after a file opened from it (KF3).
import { SvelteSet } from 'svelte/reactivity';
import type { ContextError, ContextUsage } from './bridge';
import type { TableSort } from './contextView';

export type ContextShown =
  | { kind: 'loading' }
  | { kind: 'shown'; usage: ContextUsage }
  | { kind: 'failed'; error: ContextError | null };

export class ContextKept {
  /** The answer of Claude Code, or what stands in for it. */
  shown = $state<ContextShown>({ kind: 'loading' });
  /** The sections the user opened, by their title; they stay open over "Neu laden". */
  readonly opened = new SvelteSet<string>();
  /** The groups of a table that are unfolded, as `section/group`. */
  readonly unfolded = new SvelteSet<string>();
  /** How each table is sorted, by the title of its section. */
  sorts = $state<Record<string, TableSort | null>>({});
  /** How far the content was scrolled. */
  scrollTop = 0;
}
