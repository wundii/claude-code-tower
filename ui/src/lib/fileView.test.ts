import { describe, expect, it, vi } from 'vitest';
import { createExampleBridge, type Bridge, type FileView } from './bridge';
import { FileViewState } from './fileView.svelte';

describe('FileViewState', () => {
  it('shows the text of the file that is opened', async () => {
    const file = new FileViewState(createExampleBridge());

    await file.open('/work/src/usage.rs', null);

    expect(file.view).toMatchObject({ kind: 'text', path: '/work/src/usage.rs', language: 'rust' });
  });

  it('comes up only once the file is there, so it slides in with its content', async () => {
    let answer: (view: FileView) => void = () => {};
    const loadFile = vi.fn(() => new Promise<FileView>((resolve) => (answer = resolve)));
    const file = new FileViewState({ ...createExampleBridge(), loadFile });

    const opened = file.open('/work/src/usage.rs', null);
    expect(file.path).toBeNull();

    answer({ kind: 'missing' });
    await opened;
    expect(file.path).toBe('/work/src/usage.rs');
    expect(file.view).toEqual({ kind: 'missing' });
  });

  it('stays closed if it is closed before the file is there', async () => {
    let answer: (view: FileView) => void = () => {};
    const loadFile = vi.fn(() => new Promise<FileView>((resolve) => (answer = resolve)));
    const file = new FileViewState({ ...createExampleBridge(), loadFile });

    const opened = file.open('/work/src/usage.rs', null);
    file.close();
    answer({ kind: 'missing' });
    await opened;

    expect(file.path).toBeNull();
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

  it('loads a picture from where the shown document lies', async () => {
    const loadFileImage = vi.fn(async () => 'data:image/png;base64,TWFu');
    const file = new FileViewState({ ...createExampleBridge(), loadFileImage });
    await file.open('/work/README.md', null);

    expect(await file.loadImage('assets/fenster.png')).toBe('data:image/png;base64,TWFu');
    expect(loadFileImage).toHaveBeenCalledWith('assets/fenster.png', '/work/README.md');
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
