import { fireEvent, render, screen } from '@testing-library/svelte';
import { createRawSnippet } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createExampleBridge } from './bridge';
import ConfirmDialog from './ConfirmDialog.svelte';
import DialogFrame from './DialogFrame.svelte';
import type { DialogStep } from './dialogLayout.svelte';
import { createTranslate } from './i18n';

const t = createTranslate((await createExampleBridge().loadAppShell()).texts);

function show(step: DialogStep = 'l', onEscape?: () => void) {
  const onClose = vi.fn();
  const children = createRawSnippet(() => ({
    render: () => '<button type="button">Inhalt</button>',
  }));
  const view = render(DialogFrame, {
    props: {
      name: 'test',
      step,
      title: 'Titel',
      t,
      onClose,
      children,
      ...(onEscape && { onEscape }),
    },
  });

  return { onClose, ...view };
}

const dialog = () => screen.getByRole('dialog', { name: 'Titel' });
const whole = () => screen.queryByRole('button', { name: t('dialog.whole') });
const edge = () => screen.queryByRole('button', { name: t('dialog.resize') });

describe('DialogFrame', () => {
  afterEach(() => {
    window.innerWidth = 1024;
    document.body.replaceChildren();
  });

  it('closes with Escape, its button and a click beside it, not with one inside', async () => {
    const { onClose } = show();

    await fireEvent.click(dialog());
    expect(onClose).not.toHaveBeenCalled();

    await fireEvent.keyDown(window, { key: 'Escape' });
    await fireEvent.click(screen.getByRole('button', { name: t('dialog.close') }));
    await fireEvent.click(dialog().previousElementSibling!);
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it('lets a dialog do something else with Escape', async () => {
    const onEscape = vi.fn();
    const { onClose } = show('l', onEscape);

    await fireEvent.keyDown(window, { key: 'Escape' });

    expect(onEscape).toHaveBeenCalledOnce();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('leaves Escape to a question that lies above it', async () => {
    const { onClose } = show();
    const question = render(ConfirmDialog, {
      props: {
        topic: 'Sicher?',
        text: 'Wirklich?',
        confirmLabel: 'Ja',
        cancelLabel: 'Nein',
        onConfirm: () => {},
        onCancel: () => question.unmount(),
      },
    });

    await fireEvent.keyDown(window, { key: 'Escape' });

    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('takes the keyboard, keeps it inside and gives it back', async () => {
    const before = document.body.appendChild(document.createElement('button'));
    before.focus();
    const { unmount } = show();
    expect(document.activeElement).toBe(dialog());

    edge()!.focus();
    await fireEvent.keyDown(edge()!, { key: 'Tab' });
    expect(document.activeElement).toBe(whole());
    await fireEvent.keyDown(whole()!, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(edge());

    unmount();
    expect(document.activeElement).toBe(before);
  });

  it('leaves the keyboard to what was opened out of it', () => {
    const before = document.body.appendChild(document.createElement('button'));
    const opened = document.body.appendChild(document.createElement('input'));
    before.focus();
    const { unmount } = show();

    opened.focus();
    unmount();

    expect(document.activeElement).toBe(opened);
  });

  it('gets wider at its left edge and goes back with a double click', async () => {
    window.innerWidth = 1600;
    show();
    expect(dialog().style.width).toBe('780px');

    await fireEvent.keyDown(edge()!, { key: 'ArrowLeft' });
    expect(dialog().style.width).toBe('796px');

    await fireEvent.pointerDown(edge()!);
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 600 }));
    window.dispatchEvent(new MouseEvent('pointerup'));
    await fireEvent.dblClick(edge()!);
    expect(dialog().style.width).toBe('780px');
  });

  it('takes the whole window by its button or a double click on its head, and back', async () => {
    show();

    await fireEvent.click(whole()!);
    expect(dialog().style.width).toBe('100%');
    expect(edge()).toBeNull();

    await fireEvent.dblClick(screen.getByRole('heading', { name: 'Titel' }));
    expect(dialog().style.width).toBe('780px');
  });

  it('does not take the whole window if it has little to show', async () => {
    show('m');

    expect(whole()).toBeNull();
    await fireEvent.dblClick(screen.getByRole('heading', { name: 'Titel' }));
    expect(dialog().style.width).toBe('560px');
  });
});
