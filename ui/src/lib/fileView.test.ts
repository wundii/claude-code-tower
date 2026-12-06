import { describe, expect, it, vi } from 'vitest';
import { createExampleBridge, type Bridge } from './bridge';
import { FileViewState } from './fileView.svelte';

describe('FileViewState', () => {
  it('shows the text of the file that is opened', async () => {
    const file = new FileViewState(createExampleBridge());

    await file.open('/work/src/usage.rs', null);

    expect(file.view).toMatchObject({ kind: 'text', path: '/work/src/usage.rs', language: 'rust' });
  });

  it('says that a file is missing', async () => {
    const file = new FileViewState(createExampleBridge());

    await file.open('/work/fehlt.txt', null);

    expect(file.view).toEqual({ kind: 'missing' });
  });

  it('shows no file after it is closed', async () => {
    const file = new FileViewState(createExampleBridge());
    await file.open('/work/src/usage.rs', null);

    file.close();

    expect(file.path).toBeNull();
  });

  it('opens a file in the editor with the project it belongs to', async () => {
    const openInEditor = vi.fn(async () => {});
    const bridge: Bridge = { ...createExampleBridge(), openInEditor };
    const file = new FileViewState(bridge);

    await file.openInEditor('src/usage.rs', '/work');

    expect(openInEditor).toHaveBeenCalledWith('src/usage.rs', '/work');
  });

  it('reports why the editor could not be started', async () => {
    const bridge: Bridge = {
      ...createExampleBridge(),
      openInEditor: () => Promise.reject({ kind: 'notStarted', reason: 'no such program' }),
    };
    const reportError = vi.fn();
    const file = new FileViewState(bridge, reportError);

    await file.openInEditor('src/usage.rs', '/work');

    expect(reportError).toHaveBeenCalledWith('no such program');
  });
});
