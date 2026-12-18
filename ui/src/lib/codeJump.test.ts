import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import { createExampleBridge, type CodePlace, type CodeToken, type FileView } from './bridge';
import { CODE_JUMP, type CodeJump } from './codeJump';
import { FileViewState } from './fileView.svelte';
import FileViewer from './FileViewer.svelte';
import { createTranslate } from './i18n';

const LINE = '/work/shop/src/Line.php';
const INVOICE = '/work/shop/src/Invoice.php';
const TEXTS: Record<string, string> = {
  [LINE]: '<?php\nfunction make(): Invoice\n{\n    return new Invoice();\n}\n',
  [INVOICE]: '<?php\n\nclass Invoice\n{\n}\n',
};
/** `Invoice` in line 1 and line 3 of `Line.php`. */
const TOKENS: CodeToken[] = [
  { line: 1, column: 17, length: 7, kind: 'type', deprecated: false },
  { line: 3, column: 15, length: 7, kind: 'type', deprecated: true },
];

async function show(
  definitions: CodePlace[] = [{ path: INVOICE, line: 2, column: 6, lineText: 'class Invoice' }],
) {
  const bridge = createExampleBridge();
  const t = createTranslate((await bridge.loadAppShell()).texts);
  bridge.loadFile = async (path) =>
    ({
      kind: 'text',
      path,
      language: 'php',
      text: TEXTS[path] ?? '',
      shortened: false,
    }) satisfies FileView;
  bridge.codeTokens = async (path) => (path === LINE ? TOKENS : null);
  bridge.codeDefinitions = async () => definitions;
  const file = new FileViewState(bridge);
  await file.open(LINE, '/work/shop');
  const jump: CodeJump = {
    definitions: (path, line, column) => file.definitions(path, line, column),
    jump: (from, to, projectPath) => void file.jumpTo(from, to, projectPath),
  };
  render(FileViewer, { props: { file, locale: 'de', t }, context: new Map([[CODE_JUMP, jump]]) });
  await waitFor(() => expect(document.querySelector('.token')).not.toBeNull());

  return { file, t };
}

const names = () => [...document.querySelectorAll<HTMLElement>('.token')];

describe('Strg+Klick', () => {
  it('colours the names the language server knows', async () => {
    await show();

    expect(names().map((name) => [name.textContent, name.className])).toEqual([
      ['Invoice', 'token type'],
      ['Invoice', 'token type deprecated'],
    ]);
  });

  it('underlines a name with Strg held and jumps to its definition', async () => {
    const { file } = await show();
    const [name] = names();

    await fireEvent.mouseMove(name!, { ctrlKey: true });
    await waitFor(() => expect(name!.classList.contains('jump')).toBe(true));
    await fireEvent.click(name!, { ctrlKey: true });

    await waitFor(() => expect(file.path).toBe(INVOICE));
    expect(file.place).toEqual({ from: 3, lines: [] });
  });

  it('does not underline without Strg', async () => {
    await show();
    const [name] = names();

    await fireEvent.mouseMove(name!);

    expect(name!.classList.contains('jump')).toBe(false);
  });

  it('offers a list for a name with several definitions', async () => {
    const { file, t } = await show([
      { path: INVOICE, line: 2, column: 6, lineText: 'class Invoice' },
      { path: '/work/shop/vendor/acme/Invoice.php', line: 9, column: 6, lineText: '' },
    ]);
    const [name] = names();
    await fireEvent.mouseMove(name!, { ctrlKey: true });
    await waitFor(() => expect(name!.classList.contains('jump')).toBe(true));

    await fireEvent.click(name!, { ctrlKey: true });
    const list = screen.getByRole('listbox', { name: t('code.jump.choose') });
    expect(list.textContent).toContain('class Invoice');
    expect(list.textContent).toContain('/work/shop/vendor/acme/');
    await fireEvent.keyDown(list, { key: 'ArrowDown' });
    await fireEvent.keyDown(list, { key: 'Enter' });

    await waitFor(() => expect(file.path).toBe('/work/shop/vendor/acme/Invoice.php'));
  });

  it('goes back to where it came from and forward again', async () => {
    const { file, t } = await show();
    const [name] = names();
    await fireEvent.mouseMove(name!, { ctrlKey: true });
    await waitFor(() => expect(name!.classList.contains('jump')).toBe(true));
    await fireEvent.click(name!, { ctrlKey: true });
    await waitFor(() => expect(file.path).toBe(INVOICE));

    await fireEvent.keyDown(window, { key: 'ArrowLeft', altKey: true });
    await waitFor(() => expect(file.path).toBe(LINE));
    expect(file.place).toEqual({ from: 2, lines: [] });

    await fireEvent.click(screen.getByRole('button', { name: t('code.jump.forward') }));
    await waitFor(() => expect(file.path).toBe(INVOICE));
  });
});
