import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import SelectMenu from './SelectMenu.svelte';

const OPTIONS = [
  { value: 'a', label: 'Apfel' },
  { value: 'b', label: 'Birne' },
  { value: 'c', label: 'Kirsche' },
];

async function show() {
  const onPick = vi.fn();
  render(SelectMenu, { props: { label: 'Obst', options: OPTIONS, value: 'b', onPick } });
  const button = screen.getByRole('button', { name: 'Obst: Birne' });
  await fireEvent.click(button);

  return { onPick, button };
}

describe('SelectMenu', () => {
  it('opens its list on what is chosen', async () => {
    await show();

    const chosen = screen.getByRole('option', { selected: true });
    expect(chosen.textContent).toContain('Birne');
    expect(document.activeElement).toBe(chosen);
  });

  it('hands over the choice and closes', async () => {
    const { onPick, button } = await show();

    await fireEvent.click(screen.getByRole('option', { name: 'Kirsche' }));

    expect(onPick).toHaveBeenCalledExactlyOnceWith('c');
    await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull());
    expect(document.activeElement).toBe(button);
  });

  it('says nothing when the same is chosen again', async () => {
    const { onPick } = await show();

    await fireEvent.click(screen.getByRole('option', { name: 'Birne' }));

    expect(onPick).not.toHaveBeenCalled();
  });

  it('moves with the arrow keys and stops at the end', async () => {
    await show();
    const list = screen.getByRole('listbox');

    await fireEvent.keyDown(list, { key: 'ArrowDown' });
    await fireEvent.keyDown(list, { key: 'ArrowDown' });

    expect(document.activeElement).toBe(screen.getByRole('option', { name: 'Kirsche' }));
  });

  it('keeps Escape to itself', async () => {
    await show();
    const onWindow = vi.fn();
    window.addEventListener('keydown', onWindow);

    await fireEvent.keyDown(screen.getByRole('listbox'), { key: 'Escape' });

    await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull());
    expect(onWindow).not.toHaveBeenCalled();
    window.removeEventListener('keydown', onWindow);
  });
});
