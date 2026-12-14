import { render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createExampleBridge } from './bridge';
import EmptyConversation from './EmptyConversation.svelte';
import { createTranslate } from './i18n';

const t = createTranslate((await createExampleBridge().loadAppShell()).texts);

const goals = t('console.fresh.goals').split('|');
const facts = t('console.fresh.facts').split('|');

/** The words a row of the board flaps through, read column by column. */
function words(container: HTMLElement, reels: string): string[] {
  const columns = [...container.querySelectorAll(reels)];
  const rows = columns[0]?.querySelectorAll('b').length ?? 0;
  return Array.from({ length: rows }, (_, row) =>
    columns
      .map((column) => column.querySelectorAll('b')[row]?.textContent)
      .join('')
      .trim(),
  );
}

afterEach(() => vi.restoreAllMocks());

describe('EmptyConversation', () => {
  it('says the flight is ready and hides its board from a screen reader', () => {
    const { container } = render(EmptyConversation, { props: { t } });

    expect(screen.getByText(t('console.fresh.title'))).toBeTruthy();
    expect(container.querySelector('.board')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('flaps the destination through four different words of the catalog', () => {
    const { container } = render(EmptyConversation, { props: { t } });

    const shown = words(container, '.reel.rolling');
    expect(shown).toHaveLength(4);
    expect(new Set(shown).size).toBe(4);
    for (const word of shown) expect(goals).toContain(word);
    expect(container.querySelectorAll('.reel.rolling')).toHaveLength(10);
  });

  it('picks other destinations with other luck', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const first = words(render(EmptyConversation, { props: { t } }).container, '.reel.rolling');

    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    const second = words(render(EmptyConversation, { props: { t } }).container, '.reel.rolling');

    expect(first).toEqual(goals.slice(0, 4));
    expect(second).not.toEqual(first);
  });

  it('shows something worth knowing, and not the same thing twice in a row', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);

    const first = render(EmptyConversation, { props: { t } });
    const shown = facts.find((fact) => first.queryByText(fact));
    expect(shown).toBeTruthy();
    first.unmount();

    const second = render(EmptyConversation, { props: { t } });
    const next = facts.find((fact) => second.queryByText(fact));
    expect(next).toBeTruthy();
    expect(next).not.toBe(shown);
  });

  it('keeps every destination short enough for the board and every fact in one piece', () => {
    for (const goal of goals) expect(goal.length).toBeLessThanOrEqual(10);
    expect(goals.length).toBeGreaterThan(4);
    expect(facts.length).toBeGreaterThan(1);
    for (const fact of facts) expect(fact.trim()).toBe(fact);
  });

  it('holds "boarding" and "departed" in the status, ready to flap over', () => {
    const { container } = render(EmptyConversation, { props: { t } });

    expect(words(container, '.status .reel')).toEqual([
      t('console.fresh.boarding'),
      t('console.fresh.departed'),
    ]);
  });
});
