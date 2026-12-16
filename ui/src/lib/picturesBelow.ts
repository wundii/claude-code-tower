// Below which line of the conversation the pictures stand that Claude read or wrote
// (spec 0003, BW1 to BW3).

import type { Entry } from './bridge';

/** A tool call whose picture is shown. */
export interface PictureCall {
  /** The id of the tool call. */
  id: string;
  /** The whole path of the picture. */
  path: string;
}

/**
 * The pictures below each line, by the id of the line's tool call. Pictures that were read
 * one after the other stand together below the last of these calls; one that was written
 * stands below its own. A call that still runs or failed has none to show.
 */
export function picturesBelow(conversation: Entry[]): Map<string, PictureCall[]> {
  const below = new Map<string, PictureCall[]>();
  let read: PictureCall[] = [];
  let lastRead: string | null = null;

  const endRun = () => {
    if (lastRead !== null && read.length > 0) below.set(lastRead, read);
    read = [];
    lastRead = null;
  };

  for (const entry of conversation) {
    const picture = entry.kind === 'tool' ? entry.picture : null;
    if (entry.kind !== 'tool' || !picture || isPdf(picture.path)) {
      endRun();
      continue;
    }

    const shown = entry.outcome === 'succeeded' ? [{ id: entry.id, path: picture.path }] : [];
    if (picture.written) {
      endRun();
      if (shown.length > 0) below.set(entry.id, shown);
    } else {
      read.push(...shown);
      lastRead = entry.id;
    }
  }
  endRun();

  return below;
}

/** The core names the PDF of a tool call like a picture; it is shown in another way. */
function isPdf(path: string): boolean {
  return path.toLowerCase().endsWith('.pdf');
}

/**
 * The PDF below each line, by the id of the line's tool call (spec 0026, PU1). Claude reads a
 * long PDF in several calls: if they follow one another, it stands below the last of them.
 */
export function pdfsBelow(conversation: Entry[]): Map<string, string> {
  const below = new Map<string, string>();
  let last = { id: '', path: '' };

  for (const entry of conversation) {
    const path = entry.kind === 'tool' ? entry.picture?.path : undefined;
    if (entry.kind !== 'tool' || path === undefined || !isPdf(path)) {
      last = { id: '', path: '' };
      continue;
    }
    if (entry.outcome !== 'succeeded') continue;

    if (last.path === path) below.delete(last.id);
    below.set(entry.id, path);
    last = { id: entry.id, path };
  }

  return below;
}
