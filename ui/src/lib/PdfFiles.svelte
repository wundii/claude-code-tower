<script lang="ts">
  // The files that lie in a PDF (spec 0026, PA1 to PA7): what they are, and looking at them,
  // saving them or opening them in another program.
  import type { FileView, Locale, PdfFile } from './bridge';
  import { byteSize } from './byteSize';
  import type { FileViewState } from './fileView.svelte';
  import type { Translate } from './i18n';

  let {
    pdf,
    file: shown,
    locale,
    t,
  }: {
    pdf: Extract<FileView, { kind: 'pdf' }>;
    file: FileViewState;
    locale: Locale;
    t: Translate;
  } = $props();

  /** The folder to save all files in, and those that are there already. */
  let taken = $state<{ folder: string; names: string[] } | null>(null);

  function factsOf(file: PdfFile): string {
    return [byteSize(file.bytes, locale), file.mediaType].filter(Boolean).join(' · ');
  }

  function endingOf(name: string): string {
    const dot = name.lastIndexOf('.');
    return dot > 0 ? name.slice(dot + 1, dot + 5) : '';
  }

  async function saveAll() {
    const folder = await shown.chooseFolder();
    if (folder === null) return;

    const names = await shown.savePdfFiles(pdf.path, folder, 'ask');
    taken = names.length > 0 ? { folder, names } : null;
  }

  function answer(existing: 'overwrite' | 'skip') {
    if (taken === null) return;

    void shown.savePdfFiles(pdf.path, taken.folder, existing);
    taken = null;
  }

  function bringIntoSight(node: HTMLElement, picked: boolean) {
    const list = node.parentElement;
    if (picked && list) list.scrollTop = node.offsetTop - list.offsetTop;
  }
</script>

<aside aria-label={t('pdf.files')}>
  <h3>{t('pdf.files')} <span class="count">{pdf.files.length}</span></h3>
  <ul>
    {#each pdf.files as file, index (file.name)}
      <li aria-current={shown.picked === index} use:bringIntoSight={shown.picked === index}>
        <span class="ending" aria-hidden="true">{endingOf(file.name)}</span>
        <div class="about">
          <span class="name">{file.name}</span>
          <span class="facts">{factsOf(file)}</span>
        </div>
        <div class="icons">
          <button
            type="button"
            title={t('pdf.file_view')}
            aria-label={t('pdf.file_view')}
            onclick={() => void shown.viewPdfFile(index)}
          >
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none">
              <path
                d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8Z"
                stroke="currentColor"
                stroke-width="1.3"
              />
              <circle cx="8" cy="8" r="2" stroke="currentColor" stroke-width="1.3" />
            </svg>
          </button>
          <button
            type="button"
            title={t('pdf.file_save')}
            aria-label={t('pdf.file_save')}
            onclick={() => void shown.savePdfFile(pdf.path, index, file.name)}
          >
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none">
              <path
                d="M8 2v8M4.8 7L8 10.2 11.2 7M2.5 11v2.5h11V11"
                stroke="currentColor"
                stroke-width="1.3"
              />
            </svg>
          </button>
          {#if !file.program}
            <button
              type="button"
              title={t('pdf.file_open')}
              aria-label={t('pdf.file_open')}
              onclick={() => void shown.openPdfFile(pdf.path, index, file.name)}
            >
              <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none">
                <path
                  d="M6.5 3.5h-4v10h10v-4M9 2.5h4.5V7M13 3L7.5 8.5"
                  stroke="currentColor"
                  stroke-width="1.3"
                />
              </svg>
            </button>
          {/if}
        </div>
      </li>
    {/each}
  </ul>
  {#if taken}
    <div class="taken" role="alert">
      <p>{t('pdf.taken', { names: taken.names.join(', ') })}</p>
      <div class="actions">
        <button type="button" onclick={() => answer('overwrite')}>{t('pdf.overwrite')}</button>
        <button type="button" onclick={() => answer('skip')}>{t('pdf.skip')}</button>
        <button type="button" onclick={() => (taken = null)}>{t('pdf.cancel')}</button>
      </div>
    </div>
  {:else if pdf.files.length > 1}
    <button class="all" type="button" onclick={() => void saveAll()}>{t('pdf.save_all')}</button>
  {/if}
</aside>

<style>
  aside {
    display: flex;
    flex: none;
    flex-direction: column;
    width: 290px;
    min-height: 0;
    padding: var(--space-16);
    background: var(--color-editor-gutter);
    border-left: 1px solid var(--color-editor-line);
  }

  h3 {
    margin: 0 0 var(--space-12);
    font-size: var(--font-size-md);
    color: var(--color-text-strong);
  }

  .count {
    margin-left: var(--space-4);
    font-size: var(--font-size-xs);
    font-weight: var(--font-weight-normal);
    color: var(--color-text-muted);
  }

  ul {
    display: flex;
    flex-direction: column;
    gap: var(--space-8);
    min-height: 0;
    margin: 0;
    padding: 0;
    overflow-y: auto;
    list-style: none;
  }

  li {
    display: flex;
    flex: none;
    gap: var(--space-10);
    align-items: center;
    padding: var(--space-10);
    background: var(--color-editor-background);
    border: 1px solid var(--color-editor-line);
    border-radius: var(--radius-lg);
  }

  li[aria-current='true'] {
    border-color: var(--color-brand-secondary);
  }

  .about {
    flex: 1;
    min-width: 0;
  }

  .icons {
    display: flex;
    flex: none;
  }

  .icons > button {
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    padding: 0;
    border: 0;
  }

  .icons > button:hover {
    background: var(--color-editor-line);
  }

  .ending {
    display: grid;
    flex: none;
    place-items: center;
    width: 34px;
    height: 38px;
    font-family: var(--font-code);
    font-size: var(--font-size-xs);
    font-weight: var(--font-weight-strong);
    text-transform: uppercase;
    color: var(--color-surface-ink);
    background: var(--color-editor-function);
    border-radius: var(--radius-sm);
  }

  .name {
    display: block;
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    color: var(--color-text-strong);
    overflow-wrap: anywhere;
  }

  .facts {
    display: block;
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
    overflow-wrap: anywhere;
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-6);
    margin-top: var(--space-8);
  }

  button {
    padding: var(--space-4) var(--space-8);
    font: inherit;
    font-size: var(--font-size-sm);
    color: var(--color-editor-text);
    background: none;
    border: 1px solid var(--color-editor-line-number);
    border-radius: var(--radius-md);
    cursor: pointer;
  }

  button:hover {
    color: var(--color-text-strong);
    border-color: var(--color-editor-function);
  }

  .all,
  .taken {
    flex: none;
    margin-top: var(--space-12);
  }

  .taken p {
    margin: 0;
    font-size: var(--font-size-sm);
    color: var(--color-editor-text);
    overflow-wrap: anywhere;
  }
</style>
