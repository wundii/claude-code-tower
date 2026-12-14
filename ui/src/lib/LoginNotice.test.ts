import { fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createExampleBridge } from './bridge';
import { createTranslate } from './i18n';
import LoginNotice from './LoginNotice.svelte';

const reason = 'Failed to authenticate: this login reached its time limit';
const command = "CLAUDE_CONFIG_DIR='/home/me/.claude-work' claude auth login";

describe('LoginNotice', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('says what to do, with the command and what Claude Code said', async () => {
    const t = createTranslate((await createExampleBridge().loadAppShell()).texts);
    render(LoginNotice, { props: { reason, command, t } });

    expect(screen.getByRole('status')).toBeTruthy();
    expect(screen.getByText(t('console.notice.login_needed'))).toBeTruthy();
    expect(screen.getByText(command)).toBeTruthy();
    expect(screen.getByText(t('console.notice.login_reason', { reason }))).toBeTruthy();
  });

  it('copies the command', async () => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const t = createTranslate((await createExampleBridge().loadAppShell()).texts);
    render(LoginNotice, { props: { reason, command, t } });

    await fireEvent.click(screen.getByRole('button', { name: t('console.code.copy') }));

    expect(writeText).toHaveBeenCalledWith(command);
    expect(await screen.findByRole('button', { name: t('console.code.copied') })).toBeTruthy();
  });
});
