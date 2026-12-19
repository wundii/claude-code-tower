import { describe, expect, it, vi } from 'vitest';
import { createExampleBridge, type FileView } from './bridge';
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

  it('goes to another line of the shown file without reading it again', async () => {
    const bridge = createExampleBridge();
    const file = new FileViewState(bridge);
    await file.open('/work/src/usage.rs', null);
    const loadFile = vi.spyOn(bridge, 'loadFile');

    await file.goTo('/work/src/usage.rs', null, { from: 4, lines: [] });
    expect(loadFile).not.toHaveBeenCalled();
    expect(file.place?.from).toBe(4);

    await file.goTo('/work/src/other.rs', null, { from: 2, lines: [] });
    expect(loadFile).toHaveBeenCalledOnce();
    expect(file.path).toBe('/work/src/other.rs');
  });

  it('draws a file that is read again anew only if it has changed', async () => {
    const bridge = createExampleBridge();
    const file = new FileViewState(bridge);
    await file.open('/work/src/usage.rs', null);
    const before = file.view;

    await file.reload();
    expect(file.view).toBe(before);

    vi.spyOn(bridge, 'loadFile').mockResolvedValue({ kind: 'missing' });
    await file.reload();
    expect(file.view).toEqual({ kind: 'missing' });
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

  it('leads back to where it was opened from, if the opening asked for it (spec 0040, KF3)', async () => {
    const file = new FileViewState(createExampleBridge());
    const onBack = vi.fn();
    await file.open('/work/src/usage.rs', null, null, { onBack });

    file.back();

    expect(file.path).toBeNull();
    expect(onBack).toHaveBeenCalledOnce();
  });

  it('leads nowhere when it is closed otherwise or opened without the wish', async () => {
    const file = new FileViewState(createExampleBridge());
    const onBack = vi.fn();
    await file.open('/work/src/usage.rs', null, null, { onBack });
    file.close();
    await file.open('/work/src/usage.rs', null, null, { onBack });
    await file.open('/work/README.md', null);
    file.back();

    expect(file.path).toBeNull();
    expect(onBack).not.toHaveBeenCalled();
  });

  it('loads a picture from where the shown document lies', async () => {
    const loadFileImage = vi.fn(async () => 'data:image/png;base64,TWFu');
    const file = new FileViewState({ ...createExampleBridge(), loadFileImage });
    await file.open('/work/README.md', null);

    expect(await file.loadImage('assets/fenster.png')).toBe('data:image/png;base64,TWFu');
    expect(loadFileImage).toHaveBeenCalledWith('assets/fenster.png', '/work/README.md');
  });

  it('keeps the lines a file is opened at, until it is opened without', async () => {
    const file = new FileViewState(createExampleBridge());
    const place = { from: 3, lines: ['a'] };

    await file.open('src/usage.rs', '/work', place);
    expect(file.place).toEqual(place);
    await file.open('src/usage.rs', '/work');

    expect(file.place).toBeNull();
  });
});
