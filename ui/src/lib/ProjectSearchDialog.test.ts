import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import { createExampleBridge } from './bridge';
import { createTranslate } from './i18n';
import ProjectSearchDialog from './ProjectSearchDialog.svelte';
import { ProjectSearchState } from './projectSearch.svelte';
import { SessionFilesState } from './sessionFiles.svelte';

const shell = await createExampleBridge().loadAppShell();
const t = createTranslate(shell.texts);

async function show() {
  const bridge = createExampleBridge();
  const files = new SessionFilesState(bridge);
  await files.open(
    (await bridge.listSessions()).find(({ id }) => id === 'beispiel-1')!,
    '',
  );
  const search = new ProjectSearchState(bridge, files, 0);
  search.open();
  render(ProjectSearchDialog, { props: { search, locale: 'de', t } });
  await waitFor(() => expect(hits().length).toBeGreaterThan(0));

  return { files, search };
}

const field = () => screen.getByRole('searchbox') as HTMLInputElement;
const hits = () => [...document.querySelectorAll<HTMLElement>('.hit')];
const tab = (name: string) => screen.getByRole('button', { name });

describe('ProjectSearchDialog', () => {
  it('starts in the field with what the session touched last', async () => {
    await show();

    expect(document.activeElement).toBe(field());
    expect(screen.getByRole('status').textContent).toBe(t('search.project.touched'));
    expect(tab(t('search.project.by_name')).getAttribute('aria-pressed')).toBe('true');
  });

  it('marks what was found in name and folder and counts the files', async () => {
    await show();

    await fireEvent.input(field(), { target: { value: 'ui usage' } });

    await waitFor(() =>
      expect(screen.getByRole('status').textContent).toBe(t('search.project.one_file')),
    );
    const marks = [...hits()[0]!.querySelectorAll('mark')].map((mark) => mark.textContent);
    expect(marks).toEqual(['Usage', 'ui']);
  });

  it('changes what is searched for with Tab and keeps the text', async () => {
    await show();
    await fireEvent.input(field(), { target: { value: 'tightest' } });

    await fireEvent.keyDown(field(), { key: 'Tab' });

    await waitFor(() =>
      expect(screen.getByRole('status').textContent).toBe(t('search.project.one_hit')),
    );
    expect(field().value).toBe('tightest');
    expect(hits()[0]!.textContent).toContain('limits.rs:13');
    const preview = within(screen.getByRole('region', { name: t('search.project.preview') }));
    expect(preview.getByText('crates/tower-core/src/limits.rs')).toBeTruthy();
  });

  it('picks with the arrows and opens with Enter', async () => {
    const { files } = await show();
    await fireEvent.input(field(), { target: { value: 'limits' } });
    await waitFor(() => expect(hits()).toHaveLength(1));

    await fireEvent.input(field(), { target: { value: 'crates rs' } });
    await waitFor(() => expect(hits().length).toBeGreaterThan(1));
    await fireEvent.keyDown(field(), { key: 'ArrowDown' });
    expect(hits()[1]!.getAttribute('aria-current')).toBe('true');
    const path = hits()[1]!.title;
    await fireEvent.keyDown(field(), { key: 'Enter' });

    await waitFor(() => expect(files.selectedPath).toMatch(new RegExp(`/${path}$`)));
  });

  it('asks for more than one letter before it searches the files', async () => {
    await show();
    await fireEvent.click(tab(t('search.project.by_text')));

    await fireEvent.input(field(), { target: { value: 'x' } });

    expect(await screen.findByText(t('search.project.hint'))).toBeTruthy();
  });

  it('says when nothing was found and that ignored files were left out', async () => {
    await show();

    await fireEvent.input(field(), { target: { value: 'build.log' } });

    expect(await screen.findByText(t('search.all.no_match'))).toBeTruthy();
    expect(screen.getByText(t('search.project.without_ignored'))).toBeTruthy();
    await fireEvent.click(tab(t('files.filter.ignored')));
    await waitFor(() => expect(hits()).toHaveLength(1));
  });

  it('puts the preview to the right and back, with the keyboard still in the field', async () => {
    await show();
    const room = () =>
      screen.getByRole('region', { name: t('search.project.preview') }).closest('.room')!;
    expect(room().classList.contains('stacked')).toBe(true);

    await fireEvent.click(tab(t('search.project.beside')));
    expect(room().classList.contains('stacked')).toBe(false);
    expect(document.activeElement).toBe(field());

    await fireEvent.click(tab(t('search.project.beside')));
    expect(room().classList.contains('stacked')).toBe(true);
  });

  it('closes with Escape', async () => {
    const { search } = await show();

    await fireEvent.keyDown(field(), { key: 'Escape' });

    expect(search.shown).toBe(false);
  });
});
