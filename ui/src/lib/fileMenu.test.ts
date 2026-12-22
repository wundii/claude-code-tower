import { afterEach, describe, expect, it, vi } from 'vitest';
import { createExampleBridge } from './bridge';
import { fileMenuItems, isPage } from './fileMenu';
import { createTranslate } from './i18n';
import { setPageOpener } from './links';

const t = createTranslate((await createExampleBridge().loadAppShell()).texts);

afterEach(() => setPageOpener(() => {}));

describe('fileMenuItems', () => {
  it('offers the path of any file for the clipboard', () => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    const items = fileMenuItems('/projekt/README.md', t);

    items[0]?.run();

    expect(items.map((item) => item.label)).toEqual([t('files.copy_path')]);
    expect(writeText).toHaveBeenCalledWith('/projekt/README.md');
    vi.unstubAllGlobals();
  });

  it('offers to open a page in the browser, before its path', () => {
    const opened = vi.fn();
    setPageOpener(opened);
    const items = fileMenuItems('/projekt/docs/entwurf.html', t);

    items[0]?.run();

    expect(items.map((item) => item.label)).toEqual([
      t('console.tool.browse'),
      t('files.copy_path'),
    ]);
    expect(opened).toHaveBeenCalledWith('/projekt/docs/entwurf.html');
  });

  it('takes .html and .htm for a page, in any case', () => {
    expect(['a.html', 'a.HTM', 'x/y.Html'].every(isPage)).toBe(true);
    expect(['a.md', 'html', 'a.html.txt', 'a.xhtml.bak'].some(isPage)).toBe(false);
  });
});
