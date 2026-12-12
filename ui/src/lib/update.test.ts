import { describe, expect, it, vi } from 'vitest';
import { createExampleBridge, type Bridge } from './bridge';
import { createTranslate } from './i18n';
import { UpdateState, updateNotice } from './update.svelte';

const available = {
  kind: 'available',
  version: '1.2.3',
  url: 'https://github.com/wundii/claude-code-tower/releases/tag/v1.2.3',
  install: { kind: 'deb', file: 'Tower_1.2.3_amd64.deb' },
} as const;

function bridgeThatFinds(found: Awaited<ReturnType<Bridge['checkForUpdate']>>) {
  const checkForUpdate = vi.fn(async () => found);

  return { bridge: { ...createExampleBridge(), checkForUpdate } as Bridge, checkForUpdate };
}

describe('UpdateState', () => {
  it('announces a newer version once, however often it is asked', async () => {
    const { bridge, checkForUpdate } = bridgeThatFinds(available);
    const announce = vi.fn();
    const update = new UpdateState(bridge, announce);

    await update.check();
    await update.check();

    expect(checkForUpdate).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith(available);
    expect(update.found).toEqual(available);
  });

  it('announces nothing when this Tower is the newest', async () => {
    const announce = vi.fn();
    const update = new UpdateState(bridgeThatFinds({ kind: 'current' }).bridge, announce);

    await update.check();

    expect(announce).not.toHaveBeenCalled();
    expect(update.found).toEqual({ kind: 'current' });
  });

  it('stays silent when the check finds nothing out or fails', async () => {
    const announce = vi.fn();
    const nothing = new UpdateState(bridgeThatFinds(null).bridge, announce);
    const failing = new UpdateState(
      { ...createExampleBridge(), checkForUpdate: () => Promise.reject(new Error('offline')) },
      announce,
    );

    await nothing.check();
    await failing.check();

    expect(announce).not.toHaveBeenCalled();
    expect(nothing.found).toBeNull();
    expect(failing.found).toBeNull();
  });
});

describe('updateNotice', () => {
  it('says how the version is installed where the core knows a way', async () => {
    const t = createTranslate((await createExampleBridge().loadAppShell()).texts);
    const notice = updateNotice(t, available);

    expect(notice).toContain(t('footer.update_toast', { version: '1.2.3' }));
    expect(notice).toContain('sudo apt install ./Tower_1.2.3_amd64.deb');
  });

  it('only says that the version is there on a system without a known way', async () => {
    const t = createTranslate((await createExampleBridge().loadAppShell()).texts);

    expect(updateNotice(t, { ...available, install: null })).toBe(
      t('footer.update_toast', { version: '1.2.3' }),
    );
  });
});
