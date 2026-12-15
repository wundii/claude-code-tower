<script lang="ts">
  // What is picked in the history (spec 0021, C1 to C6): a commit with its message and files,
  // or the files that differ over several commits. A picked file shows
  // how it differs there, over the whole log.
  import type { Locale } from './bridge';
  import GitCommitFiles from './GitCommitFiles.svelte';
  import type { GitLogState } from './gitLog.svelte';
  import { commitTime } from './gitTime';
  import type { Translate } from './i18n';

  let {
    log,
    locale,
    t,
  }: {
    log: GitLogState;
    locale: Locale;
    t: Translate;
  } = $props();

  /** So many branches are named; the others are counted. */
  const NAMED = 2;
  const COPIED_MS = 1500;

  const detail = $derived(log.detail);
  const several = $derived(log.selected.length > 1);
  const files = $derived(log.files);
  const gone = $derived(several ? log.range === null : detail === null);

  const message = $derived.by(() => {
    const text = detail?.message.trim() ?? '';
    const end = text.indexOf('\n');

    return end < 0
      ? { subject: text, body: '' }
      : { subject: text.slice(0, end), body: text.slice(end).trim() };
  });

  const holders = $derived.by(() => {
    const branches = detail?.branches ?? [];
    if (branches.length === 0) return null;

    const names = branches.slice(0, NAMED).join(', ');
    const rest = branches.length - NAMED;
    const text =
      rest > 0
        ? t('git_log.detail.in_more', { names, count: `${rest}` })
        : t('git_log.detail.in', { names });

    return { text, all: branches.join('\n') };
  });

  let copied = $state(false);

  function copyId(id: string) {
    void navigator.clipboard.writeText(id);
    copied = true;
    setTimeout(() => (copied = false), COPIED_MS);
  }
</script>

<section class="detail" aria-label={t('git_log.detail.label')}>
  {#if log.selected.length === 0}
    <p class="view-note">{t('git_log.detail.nothing')}</p>
  {:else if gone}
    <p class="view-note">{t('git_log.detail.gone')}</p>
  {:else if files !== null}
    <div class="view-scroll content">
      {#if several}
        <h3>{t('git_log.detail.several', { count: `${log.selected.length}` })}</h3>
      {:else if detail}
        <h3>{message.subject}</h3>
        {#if message.body !== ''}<p class="body">{message.body}</p>{/if}
        <p class="who">
          <strong>{detail.author.name}</strong>
          <span class="mail">{detail.author.email}</span>
          <time>{commitTime(detail.author.atSeconds, locale)}</time>
        </p>
        {#if detail.committer}
          <p class="quiet" title={detail.committer.email}>
            {t('git_log.detail.committer', {
              name: detail.committer.name,
              when: commitTime(detail.committer.atSeconds, locale),
            })}
          </p>
        {/if}
        <p class="id">
          <code>{detail.id}</code>
          <button type="button" class="link" onclick={() => copyId(detail.id)}>
            {copied ? t('console.code.copied') : t('git_log.copy_id')}
          </button>
        </p>
        {#if detail.parents.length > 0}
          <p class="quiet">
            {t('git_log.detail.parents')}:
            {#each detail.parents as parent (parent)}
              <button type="button" class="link parent" onclick={() => void log.jump(parent)}>
                {parent.slice(0, 7)}
              </button>
            {/each}
          </p>
        {/if}
        {#if holders}<p class="quiet" title={holders.all}>{holders.text}</p>{/if}
      {/if}

      <h4>
        {files.length === 0
          ? t('git_log.detail.no_files')
          : t('git_log.detail.files', { count: `${files.length}` })}
      </h4>
      <GitCommitFiles {files} onPick={(file) => void log.openDiff(file)} {t} />
    </div>
  {/if}
</section>

<style>
  .detail {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-width: 0;
  }

  .content {
    padding: 14px 14px 20px;
  }

  h3 {
    margin: 0 0 8px;
    font-size: 14px;
    font-weight: 700;
    line-height: 1.4;
    color: var(--color-text-strong);
    overflow-wrap: anywhere;
    user-select: text;
  }

  h4 {
    margin: 16px 0 6px;
    padding-top: 12px;
    font-size: 12px;
    font-weight: 600;
    color: var(--color-text-muted);
    border-top: 1px solid var(--color-surface-line);
  }

  p {
    margin: 0 0 6px;
    font-size: 12.5px;
    overflow-wrap: anywhere;
  }

  .body {
    margin-bottom: 12px;
    color: var(--color-text-normal);
    white-space: pre-wrap;
    user-select: text;
  }

  .who {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 8px;
    color: var(--color-text-muted);
    user-select: text;
  }

  .who strong {
    color: var(--color-text-strong);
  }

  .quiet {
    color: var(--color-text-muted);
  }

  .id {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 10px;
    align-items: baseline;
  }

  code {
    font-family: var(--font-code);
    font-size: 11.5px;
    color: var(--color-text-muted);
    user-select: text;
  }

  .link {
    padding: 0;
    font: inherit;
    color: var(--color-brand-secondary-end);
    background: none;
    border: 0;
    cursor: pointer;
  }

  .link:hover {
    text-decoration: underline;
  }

  .parent {
    margin-right: 6px;
    font-family: var(--font-code);
    font-size: 11.5px;
  }
</style>
