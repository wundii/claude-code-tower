import { describe, expect, it, vi } from 'vitest';
import { createExampleBridge, EXAMPLE_PLUGINS, type Bridge } from './bridge';
import { PluginUpdatesState } from './pluginUpdates.svelte';

function bridgeThatFinds(found: Awaited<ReturnType<Bridge['checkPluginUpdates']>>) {
  const checkPluginUpdates = vi.fn(async () => found);

  return {
    bridge: { ...createExampleBridge(), checkPluginUpdates } as Bridge,
    checkPluginUpdates,
  };
}

describe('PluginUpdatesState', () => {
  it('checks once and counts the plugins with an update', async () => {
    const { bridge, checkPluginUpdates } = bridgeThatFinds(EXAMPLE_PLUGINS);
    const plugins = new PluginUpdatesState(bridge);

    const first = plugins.check();
    expect(plugins.checking).toBe(true);
    await first;
    await plugins.check();

    expect(checkPluginUpdates).toHaveBeenCalledTimes(1);
    expect(plugins.checking).toBe(false);
    expect(plugins.found).toEqual(EXAMPLE_PLUGINS);
    expect(plugins.updates).toBe(1);
  });

  it('has nothing to show without plugins or if the check fails', async () => {
    const none = new PluginUpdatesState(bridgeThatFinds(null).bridge);
    const failing = new PluginUpdatesState({
      ...createExampleBridge(),
      checkPluginUpdates: () => Promise.reject(new Error('no claude')),
    } as Bridge);

    await none.check();
    await failing.check();

    expect(none.found).toBeNull();
    expect(failing.found).toBeNull();
    expect(failing.checking).toBe(false);
    expect(failing.updates).toBe(0);
  });
});
