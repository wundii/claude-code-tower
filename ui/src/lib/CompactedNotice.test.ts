import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import CompactedNotice from './CompactedNotice.svelte';
import { createExampleBridge } from './bridge';
import { createTranslate } from './i18n';

const t = createTranslate((await createExampleBridge().loadAppShell()).texts);

describe('CompactedNotice', () => {
  it('shows the new context only while it is unfolded', async () => {
    render(CompactedNotice, { summary: 'What was said', t });
    const button = screen.getByRole('button', { name: t('console.notice.compacted_summary') });

    expect(screen.getByRole('status').textContent).toBe(t('console.notice.compacted'));
    expect(screen.queryByText('What was said')).toBeNull();

    await fireEvent.click(button);
    expect(screen.getByText('What was said')).toBeTruthy();

    await fireEvent.click(button);
    expect(screen.queryByText('What was said')).toBeNull();
  });

  it('offers nothing to unfold as long as the new context is not known', () => {
    render(CompactedNotice, { summary: null, t });

    expect(screen.queryByRole('button')).toBeNull();
  });
});
