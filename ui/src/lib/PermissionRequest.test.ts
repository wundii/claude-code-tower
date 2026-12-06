import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import PermissionRequest from './PermissionRequest.svelte';
import { createExampleBridge } from './bridge';
import type { Decision } from './bridge';
import { createTranslate } from './i18n';

async function show(decision: Decision) {
  const t = createTranslate((await createExampleBridge().loadAppShell()).texts);
  const onDecide = vi.fn();

  render(PermissionRequest, {
    props: { tool: 'Bash', summary: 'pnpm update', decision, t, onDecide },
  });

  return { t, onDecide };
}

describe('PermissionRequest', () => {
  it('says what Claude wants to do', async () => {
    const { t } = await show('open');

    expect(screen.getByText(t('console.permission.title', { tool: 'Bash' }))).toBeTruthy();
    expect(screen.getByText('pnpm update')).toBeTruthy();
  });

  it('reports that the user allows it', async () => {
    const { t, onDecide } = await show('open');

    await fireEvent.click(screen.getByRole('button', { name: t('console.permission.allow') }));

    expect(onDecide).toHaveBeenCalledWith(true);
  });

  it('reports that the user denies it', async () => {
    const { t, onDecide } = await show('open');

    await fireEvent.click(screen.getByRole('button', { name: t('console.permission.deny') }));

    expect(onDecide).toHaveBeenCalledWith(false);
  });

  it.each([
    ['allowed', 'console.permission.allowed'],
    ['denied', 'console.permission.denied'],
    ['dropped', 'console.request.dropped'],
  ] as const)('shows a request that is %s without buttons', async (decision, key) => {
    const { t } = await show(decision);

    expect(screen.getByText(t(key))).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
