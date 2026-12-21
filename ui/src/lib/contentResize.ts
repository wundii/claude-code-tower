// Tells when what a scrolling view shows changes its height after it was drawn: an image
// that loads, a diagram that is drawn, a font that arrives, the room of the view itself.
// The engine of the window sends no event for that.

/** Calls `changed` whenever the view or one of its children changes its size. Returns how to
 *  stop. Does nothing where the engine has no `ResizeObserver`, as in the tests. */
export function onContentResize(view: HTMLElement, changed: () => void): () => void {
  if (typeof ResizeObserver === 'undefined') return () => {};

  const sizes = new ResizeObserver(changed);
  sizes.observe(view);
  for (const child of view.children) sizes.observe(child);

  // Children come and go with the conversation.
  const children = new MutationObserver((records) => {
    for (const record of records) {
      for (const node of record.addedNodes) if (node instanceof Element) sizes.observe(node);
      for (const node of record.removedNodes) if (node instanceof Element) sizes.unobserve(node);
    }
  });
  children.observe(view, { childList: true });

  return () => {
    sizes.disconnect();
    children.disconnect();
  };
}
