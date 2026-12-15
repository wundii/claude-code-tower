// Loading what is heavy only once it comes into sight, as a Svelte action.

/** Calls `load` once, as soon as the element is to be seen. */
export function whenInSight(node: HTMLElement, load: () => void): { destroy?: () => void } {
  if (typeof IntersectionObserver === 'undefined') {
    load();
    return {};
  }

  const observer = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;

    observer.disconnect();
    load();
  });
  observer.observe(node);

  return { destroy: () => observer.disconnect() };
}
