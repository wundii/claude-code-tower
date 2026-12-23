import { render, screen } from '@testing-library/svelte';
import { tick } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createExampleBridge } from './bridge';
import EmptyConversation from './EmptyConversation.svelte';
import { createTranslate } from './i18n';

const t = createTranslate((await createExampleBridge().loadAppShell()).texts);

const PASS = { project: 'tower', branch: 'main', account: 'main', number: 7 };
const facts = t('console.fresh.facts').split('|');

afterEach(() => vi.restoreAllMocks());

describe('EmptyConversation', () => {
  it('says the flight is ready and hides its pass from a screen reader', () => {
    const { container } = render(EmptyConversation, { props: { t, pass: PASS } });

    expect(screen.getByText(t('console.fresh.title'))).toBeTruthy();
    expect(container.querySelector('.pass')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('shows something worth knowing, and not the same thing twice in a row', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);

    const first = render(EmptyConversation, { props: { t, pass: PASS } });
    const shown = facts.find((fact) => first.queryByText(fact));
    expect(shown).toBeTruthy();
    first.unmount();

    const second = render(EmptyConversation, { props: { t, pass: PASS } });
    const next = facts.find((fact) => second.queryByText(fact));
    expect(next).toBeTruthy();
    expect(next).not.toBe(shown);
  });

  it('keeps every fact in one piece', () => {
    for (const fact of facts) expect(fact.trim()).toBe(fact);
  });

  it('holds "departed" in the status, ready to flap over', async () => {
    const { container } = render(EmptyConversation, { props: { t, pass: PASS } });
    await tick();

    const waiting = [...container.querySelectorAll('.status .lands.waits')];
    expect(
      waiting
        .map((half) => half.textContent)
        .join('')
        .trim(),
    ).toBe(t('console.fresh.departed'));
  });

  it('holds the sheets of the start, to be swept away with the first message', () => {
    const { container } = render(EmptyConversation, { props: { t, pass: PASS } });

    expect(container.querySelectorAll('.sheets i')).toHaveLength(3);
    expect(container.querySelector('.sheets')?.getAttribute('aria-hidden')).toBe('true');
  });
});
