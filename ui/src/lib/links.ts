// Opens the links of a conversation. Who starts the app says how (the bridge); until then,
// and in tests, a link opens nothing.

/** Opens an address in the user's browser. */
export type OpenLink = (address: string) => void;

let opener: OpenLink = () => {};

/** Sets how links are opened from now on. */
export function setLinkOpener(open: OpenLink): void {
  opener = open;
}

/** Opens the link, if the click on it was meant to: with Ctrl held, as in editors and terminals. */
export function openOnCtrlClick(event: MouseEvent, address: string): void {
  if (!event.ctrlKey || event.button !== 0) return;

  event.preventDefault();
  opener(address);
}
