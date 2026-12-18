// Links in the conversation that lead to a merge request of a project Tower can review
// (on a GitLab or GitHub where Tower is signed in): they get a way into the review in Tower
// beside the address. Links to other merge requests stay plain links.

import { getContext, setContext } from 'svelte';
import type { MergeRequestHome } from './bridge';

/** A merge request a link leads to, in a project of Tower. */
export interface LinkedMergeRequest {
  home: MergeRequestHome;
  number: number;
}

/** What the conversation can ask about a link, and how it opens the review. */
export interface MergeRequestLinks {
  find(href: string): LinkedMergeRequest | null;
  open(found: LinkedMergeRequest): void;
  /** What the button into the review says, for a screen reader and as its tooltip. */
  label(found: LinkedMergeRequest): string;
}

/**
 * The merge request the address leads to, if it lies in one of the homes:
 * `https://host/<path>/-/merge_requests/<n>` on GitLab, `https://host/<path>/pull/<n>` on
 * GitHub. Anything after the number (`/diffs`, `#note_1`) does not matter.
 */
export function findMergeRequest(
  href: string,
  homes: MergeRequestHome[],
): LinkedMergeRequest | null {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;

  const host = url.hostname.toLowerCase();
  const path = url.pathname.replace(/^\/+/, '');
  for (const home of homes) {
    if (home.host.toLowerCase() !== host) continue;
    const marker = home.kind === 'gitLab' ? '/-/merge_requests/' : '/pull/';
    const prefix = `${home.path}${marker}`.toLowerCase();
    if (!path.toLowerCase().startsWith(prefix)) continue;
    const number = /^(\d+)(?:[/?#]|$)/.exec(path.slice(prefix.length))?.[1];
    if (number !== undefined) return { home, number: Number(number) };
  }
  return null;
}

/** Where the links are kept for the Markdown below; tests hand them in under it. */
export const MERGE_REQUEST_LINKS = Symbol('merge-request-links');

/** Lets the Markdown below find the merge requests of links. */
export function provideMergeRequestLinks(links: MergeRequestLinks): void {
  setContext(MERGE_REQUEST_LINKS, links);
}

export function mergeRequestLinks(): MergeRequestLinks | undefined {
  return getContext<MergeRequestLinks | undefined>(MERGE_REQUEST_LINKS);
}
