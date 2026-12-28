import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import windowConfig from '../../../crates/tower-app/tauri.conf.json';
import page from '../../index.html?raw';
import { createExampleBridge } from './bridge';
import { showsIntro, StartState } from './start.svelte';

describe('StartState', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('knows which parts are read', () => {
    const start = new StartState();

    start.ready('sessions');
    start.ready('sessions');

    expect(start.isReady('sessions')).toBe(true);
    expect(start.isReady('projects')).toBe(false);
  });

  it('lets the board stand a moment, even if everything is read at once', async () => {
    const start = new StartState();
    const finished = vi.fn();

    void start.finish().then(finished);
    await vi.advanceTimersByTimeAsync(899);
    expect(start.phase).toBe('boarding');

    await vi.advanceTimersByTimeAsync(1);
    expect(start.phase).toBe('cleared');
    expect(finished).not.toHaveBeenCalled();
  });

  it('clears the start, is swept away and is gone', async () => {
    const start = new StartState();
    await vi.advanceTimersByTimeAsync(5000);
    const finished = vi.fn();

    void start.finish().then(finished);
    // The last row keeps its moment after a long start, too.
    await vi.advanceTimersByTimeAsync(299);
    expect(start.phase).toBe('boarding');
    await vi.advanceTimersByTimeAsync(1);
    expect(start.phase).toBe('cleared');

    await vi.advanceTimersByTimeAsync(700);
    expect(start.phase).toBe('leaving');
    expect(finished).not.toHaveBeenCalled();

    // Three sheets of 500 ms, each 90 ms behind the other.
    await vi.advanceTimersByTimeAsync(680);
    expect(start.phase).toBe('gone');
    expect(finished).toHaveBeenCalledOnce();
  });
});

describe('showsIntro', () => {
  it('shows the board in the window of Tower', () => {
    expect(showsIntro({ insideTauri: true, search: '', lessMotion: false })).toBe(true);
  });

  it('shows none to someone who asked for less motion', () => {
    expect(showsIntro({ insideTauri: true, search: '?intro', lessMotion: true })).toBe(false);
  });

  it('shows it outside the window only if the address asks for it', () => {
    expect(showsIntro({ insideTauri: false, search: '', lessMotion: false })).toBe(false);
    expect(
      showsIntro({ insideTauri: false, search: '?example=empty&intro', lessMotion: false }),
    ).toBe(true);
  });
});

describe('the ground of the window before the theme is there', () => {
  it('is the darkest surface of the theme, in the page and in the window itself', async () => {
    const ink = (await createExampleBridge().loadAppShell()).theme.colors.surface.ink;

    expect(page).toContain(`style="background: ${ink}"`);
    expect(windowConfig.app.windows[0]?.backgroundColor).toBe(ink);
  });
});

describe('the Content Security Policy of the window', () => {
  it('lets in the styles that CodeMirror, xterm.js and Mermaid add themselves', () => {
    // Tauri gives each style element of the page a nonce, which switches 'unsafe-inline' off.
    expect(page).not.toContain('<style');
    expect(windowConfig.app.security.csp).toContain("style-src 'self' 'unsafe-inline'");
  });

  it('lets in the small fonts the build writes into the styles', () => {
    expect(windowConfig.app.security.csp).toContain("font-src 'self' data:");
  });
});
