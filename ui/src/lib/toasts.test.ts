import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TOAST_LIFETIME_MS, ToastsState } from './toasts.svelte';

describe('ToastsState', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('shows toasts in the order they came, the newest last', () => {
    const toasts = new ToastsState();

    toasts.show('info', 'first');
    toasts.show('success', 'second');

    expect(toasts.list.map((toast) => toast.text)).toEqual(['first', 'second']);
  });

  it('lets an info and a success leave by themselves', () => {
    const toasts = new ToastsState();
    toasts.show('info', 'info');
    toasts.show('success', 'success');

    vi.advanceTimersByTime(TOAST_LIFETIME_MS - 1);
    expect(toasts.list).toHaveLength(2);

    vi.advanceTimersByTime(1);
    expect(toasts.list).toEqual([]);
  });

  it('says which toasts stay', () => {
    const toasts = new ToastsState();

    toasts.show('info', 'Hinweis');
    toasts.show('error', 'Fehler');
    toasts.show('success', 'Neue Version', { label: 'Ansehen', run: () => undefined });

    expect(toasts.list.map((toast) => toast.stays)).toEqual([false, true, true]);
  });

  it('keeps an error until it is dismissed', () => {
    const toasts = new ToastsState();
    toasts.show('error', 'failed');

    vi.advanceTimersByTime(TOAST_LIFETIME_MS * 10);
    expect(toasts.list).toHaveLength(1);

    toasts.dismiss(toasts.list[0]!.id);
    expect(toasts.list).toEqual([]);
  });

  it('keeps a toast with an action until it is dismissed', () => {
    const toasts = new ToastsState();
    toasts.show('info', 'new version', { label: 'open', run: () => {} });

    vi.advanceTimersByTime(TOAST_LIFETIME_MS * 10);

    expect(toasts.list).toHaveLength(1);
  });

  it('does not show the same text twice at a time', () => {
    const toasts = new ToastsState();

    toasts.show('error', 'failed');
    toasts.show('error', 'failed');

    expect(toasts.list).toHaveLength(1);
  });

  it('shows a text again after its toast is gone', () => {
    const toasts = new ToastsState();
    toasts.show('error', 'failed');
    toasts.dismiss(toasts.list[0]!.id);

    toasts.show('error', 'failed');

    expect(toasts.list).toHaveLength(1);
  });

  it('dismisses only the toast that was asked for', () => {
    const toasts = new ToastsState();
    toasts.show('error', 'first');
    toasts.show('error', 'second');

    toasts.dismiss(toasts.list[0]!.id);

    expect(toasts.list.map((toast) => toast.text)).toEqual(['second']);
  });
});
