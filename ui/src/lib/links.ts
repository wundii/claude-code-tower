// Opens the links of a conversation. Who starts the app says how (the bridge); until then,
// and in tests, a link opens nothing.

/** Opens an address in the user's browser, or a file in the program for it. */
export type OpenLink = (address: string) => unknown;

let opener: OpenLink = () => {};

/** Sets how links are opened from now on. */
export function setLinkOpener(open: OpenLink): void {
  opener = open;
}

/** The address of a file on this machine, for opening it in the desktop's program for it. */
export function fileAddress(path: string): string {
  return `file://${path.split('/').map(encodeURIComponent).join('/')}`;
}

/** Opens an address the app itself offers, e.g. the page of a release. */
export function openLink(address: string): void {
  opener(address);
}

/** Opens a page a session wrote, by the path of its file. */
export type OpenPage = (path: string) => void;

let pageOpener: OpenPage = () => {};

/** Sets how pages are opened from now on. */
export function setPageOpener(open: OpenPage): void {
  pageOpener = open;
}

/** Opens a page a session wrote in the user's browser. */
export function openPage(path: string): void {
  pageOpener(path);
}

/** Opens the link, if the click on it was meant to: with Ctrl held, as in editors and terminals. */
export function openOnCtrlClick(event: MouseEvent, address: string): void {
  if (!event.ctrlKey || event.button !== 0) return;

  event.preventDefault();
  opener(address);
}

/** The mark on the root element while Ctrl is held: a link then shows the hand that opens it. */
export const LINK_KEY_MARK = 'linkKey';

/**
 * Marks the root element for as long as Ctrl is held, so that styles can tell. The pointer's
 * moves count too: Ctrl may have gone down or up while another window had the keyboard.
 */
export function watchLinkKey(view: Window, root: HTMLElement): void {
  const mark = (held: boolean) => {
    if (held) root.dataset[LINK_KEY_MARK] = '';
    else delete root.dataset[LINK_KEY_MARK];
  };
  // The event of Ctrl itself cannot be asked whether Ctrl is held: when the key goes up, some
  // web views still say it is. So Ctrl's own events count by their kind.
  const follow = (event: KeyboardEvent) => {
    mark(event.key === 'Control' ? event.type === 'keydown' : event.ctrlKey);
  };

  view.addEventListener('keydown', follow);
  view.addEventListener('keyup', follow);
  view.addEventListener('mousemove', (event) => mark(event.ctrlKey));
  view.addEventListener('blur', () => mark(false));
}
