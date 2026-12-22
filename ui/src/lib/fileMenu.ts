// What the menu at the row of a file offers (spec 0019, D6): its path for the clipboard and,
// for a page, the way into the browser.

import type { Translate } from './i18n';
import { openPage } from './links';
import type { MenuItem } from './PopupMenu.svelte';

/** Whether a file of this name is a page a browser shows. */
export function isPage(name: string): boolean {
  return /\.html?$/i.test(name);
}

/** The entries of the menu of the file at `path`. */
export function fileMenuItems(path: string, t: Translate): MenuItem[] {
  const copy: MenuItem = {
    label: t('files.copy_path'),
    run: () => void navigator.clipboard.writeText(path),
  };
  if (!isPage(path)) return [copy];

  return [{ label: t('console.tool.browse'), run: () => openPage(path) }, copy];
}
