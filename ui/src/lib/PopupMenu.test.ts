import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import PopupMenu from './PopupMenu.svelte';

function show() {
  const add = vi.fn();
  const remove = vi.fn();
  render(PopupMenu, {
    props: {
      label: 'Aktionen',
      items: [
        { label: 'Hinzufügen', run: add },
        { label: 'Gesperrt', disabled: true, run: vi.fn() },
        { label: 'Entfernen', danger: true, run: remove },
      ],
    },
  });

  return { add, remove, button: screen.getByLabelText('Aktionen') };
}

describe('PopupMenu', () => {
  it('names its three dots for a screen reader but shows no tip on hover', () => {
    const { button } = show();

    expect(button.getAttribute('aria-label')).toBe('Aktionen');
    expect(button.hasAttribute('title')).toBe(false);
  });

  it('keeps the tip on the three bars', () => {
    render(PopupMenu, { props: { label: 'Menü', icon: 'bars', items: [] } });

    expect(screen.getByLabelText('Menü').getAttribute('title')).toBe('Menü');
  });

  it('shows its entries only once it is opened', async () => {
    const { button } = show();
    expect(screen.queryByRole('menu')).toBeNull();

    await fireEvent.click(button);

    expect(screen.getAllByRole('menuitem')).toHaveLength(3);
    expect(button.getAttribute('aria-expanded')).toBe('true');
  });

  it('keeps a press beside the menu from what the menu stands in', async () => {
    const { button } = show();
    const pressed = vi.fn();
    document.body.addEventListener('mousedown', pressed);
    document.body.addEventListener('dblclick', pressed);
    await fireEvent.click(button);
    const backdrop = document.querySelector('.backdrop')!;

    await fireEvent.mouseDown(backdrop);
    await fireEvent.dblClick(backdrop);

    expect(pressed).not.toHaveBeenCalled();
    document.body.removeEventListener('mousedown', pressed);
    document.body.removeEventListener('dblclick', pressed);
  });

  it('closes on a click beside the menu', async () => {
    const { button } = show();
    await fireEvent.click(button);

    await fireEvent.click(document.querySelector('.backdrop')!);

    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  });

  it('runs the chosen entry and closes', async () => {
    const { remove, button } = show();
    await fireEvent.click(button);

    await fireEvent.click(screen.getByText('Entfernen'));

    expect(remove).toHaveBeenCalledOnce();
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  });

  it('closes on Escape without running anything', async () => {
    const { add, remove, button } = show();
    await fireEvent.click(button);

    await fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });

    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    expect(add).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });

  it('moves through the entries with the arrow keys and skips a disabled one', async () => {
    const { button } = show();
    await fireEvent.click(button);
    await waitFor(() => expect(document.activeElement?.textContent?.trim()).toBe('Hinzufügen'));

    await fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowDown' });

    expect(document.activeElement?.textContent?.trim()).toBe('Entfernen');
  });

  it('marks the one of several choices that holds', async () => {
    render(PopupMenu, {
      props: {
        label: 'Größe',
        items: [
          { label: 'Klein', checked: false, run: vi.fn() },
          { label: 'Groß', checked: true, run: vi.fn() },
        ],
      },
    });

    await fireEvent.click(screen.getByLabelText('Größe'));

    const choices = screen.getAllByRole('menuitemradio');
    expect(choices.map((choice) => choice.getAttribute('aria-checked'))).toEqual(['false', 'true']);
    expect(choices[0]?.querySelector('.check')).toBeNull();
    expect(choices[1]?.querySelector('.check')).toBeInstanceOf(SVGElement);
  });

  it('opens above its button where what it stands in would cut it off below', async () => {
    const { button } = show();
    const list = button.closest('div')!.parentElement!;
    list.style.overflowY = 'auto';
    list.getBoundingClientRect = () => ({ top: 0, bottom: 400 }) as DOMRect;
    button.getBoundingClientRect = () => ({ top: 360, bottom: 386 }) as DOMRect;

    await fireEvent.click(button);

    expect(button.getAttribute('data-opens')).toBe('up');
    expect(screen.getByRole('menu').classList.contains('upward')).toBe(true);
  });

  it('opens below its button where there is room', async () => {
    const { button } = show();
    button.getBoundingClientRect = () => ({ top: 20, bottom: 46 }) as DOMRect;

    await fireEvent.click(button);

    expect(button.hasAttribute('data-opens')).toBe(false);
  });
});
