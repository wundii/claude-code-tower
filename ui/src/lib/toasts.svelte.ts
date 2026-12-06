// Toasts: short messages shown above the window (spec 0002, T1 to T8). Any part of the UI
// can show one. The caller passes the finished text; this module knows no wording.

export type ToastKind = 'info' | 'success' | 'error';

/** A button on a toast. */
export interface ToastAction {
  label: string;
  run: () => void;
}

export interface Toast {
  id: number;
  kind: ToastKind;
  text: string;
  action?: ToastAction;
  /** It stays until the user dismisses it; the others leave by themselves. */
  stays: boolean;
}

/** How long a toast without an action stays before it leaves by itself. */
export const TOAST_LIFETIME_MS = 6000;

export class ToastsState {
  /** The toasts on screen, oldest first. */
  list = $state<Toast[]>([]);

  #nextId = 1;

  /**
   * Shows a toast. Errors and toasts with an action stay until dismissed; the others leave
   * after a few seconds. A text that is already on screen is not shown twice.
   */
  show(kind: ToastKind, text: string, action?: ToastAction): void {
    if (this.list.some((toast) => toast.text === text)) return;

    const id = this.#nextId++;
    const stays = kind === 'error' || action !== undefined;
    this.list = [...this.list, { id, kind, text, action, stays }];

    if (!stays) {
      setTimeout(() => this.dismiss(id), TOAST_LIFETIME_MS);
    }
  }

  dismiss(id: number): void {
    this.list = this.list.filter((toast) => toast.id !== id);
  }
}
