import { render, screen } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import { createExampleBridge } from './bridge';
import ConversationSkeleton from './ConversationSkeleton.svelte';
import { createTranslate } from './i18n';

const t = createTranslate((await createExampleBridge().loadAppShell()).texts);

describe('ConversationSkeleton', () => {
  it('stands in for a conversation and says so to a screen reader', () => {
    const { container } = render(ConversationSkeleton, { props: { t } });

    expect(screen.getByRole('status', { name: t('console.loading') })).toBeTruthy();
    expect(container.querySelectorAll('.you')).toHaveLength(2);
    expect(container.querySelectorAll('.answer')).toHaveLength(2);
  });
});
