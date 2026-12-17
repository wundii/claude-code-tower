// The keyboard in a dialog (spec 0030, SR5): it stays inside while the dialog is open, and
// goes back to where it was afterwards.
import { onDestroy } from 'svelte';

const REACHABLE = 'button, input, select, textarea, a[href], [tabindex]';

/** Call while a dialog is set up: what has the keyboard then gets it back in the end. */
export function returnFocus(): void {
  const before = document.activeElement;

  onDestroy(() => {
    const now = document.activeElement;
    // Whatever was opened out of the dialog may have taken the keyboard already.
    const left =
      now === null || now === document.body || now.closest('[aria-modal="true"]') !== null;
    if (left && before instanceof HTMLElement) before.focus({ preventScroll: true });
  });
}

/** Keeps Tab inside: after the last control comes the first, and the other way round. */
export function keepTabInside(event: KeyboardEvent, dialog: HTMLElement | undefined): void {
  if (event.key !== 'Tab' || event.defaultPrevented || !dialog) return;

  const controls = [...dialog.querySelectorAll<HTMLElement>(REACHABLE)].filter(
    (control) =>
      control.tabIndex >= 0 &&
      !control.matches(':disabled') &&
      (control.checkVisibility?.() ?? true),
  );
  const end = event.shiftKey ? controls[0] : controls.at(-1);
  const inside = event.target instanceof Node && dialog.contains(event.target);
  if (inside && event.target !== end) return;

  event.preventDefault();
  (event.shiftKey ? controls.at(-1) : controls[0])?.focus();
}
