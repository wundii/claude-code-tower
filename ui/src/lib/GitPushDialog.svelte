<script lang="ts">
  // What a push would send, before it goes out (spec 0021, U1 to U3): where to, and each
  // commit with its files on a click.
  import type { Bridge, CommitFile, Locale, PushPreview } from './bridge';
  import GitLineCounts from './GitLineCounts.svelte';
  import { commitTime } from './gitTime';
  import type { Translate } from './i18n';
  import SelectMenu from './SelectMenu.svelte';

  let {
    preview,
    loadCommit,
    locale,
    t,
    onRemote,
    onPush,
    onClose,
  }: {
    preview: PushPreview;
    loadCommit: (id: string) => ReturnType<Bridge['gitCommit']>;
    locale: Locale;
    t: Translate;
    /** The user wants the new branch on this remote. */
    onRemote: (remote: string) => void;
    onPush: () => void;
    onClose: () => void;
  } = $props();

  const title = $derived(t('git_log.remote.push_branch', { branch: preview.branch }));
  const target = $derived(`${preview.remote}/${preview.branch}`);
  const unnamed = $derived(preview.count - preview.commits.length);

  let opened = $state<string | null>(null);
  let files = $state.raw<CommitFile[]>([]);
  let cancelButton = $state<HTMLButtonElement>();

  // The harmless answer has the focus.
  $effect(() => cancelButton?.focus());

  async function toggle(id: string) {
    if (opened === id) {
      opened = null;
      return;
    }
    opened = id;
    files = [];
    const detail = await loadCommit(id).catch(() => null);
    if (opened === id) files = detail?.files ?? [];
  }
</script>

<svelte:window
  onkeydown={(event) => {
    if (event.key === 'Escape') onClose();
  }}
/>

<div
  class="backdrop"
  role="presentation"
  onclick={(event) => {
    if (event.target === event.currentTarget) onClose();
  }}
>
  <div class="dialog" role="dialog" aria-modal="true" aria-label={title}>
    <h2>{title}</h2>
    <p class="way">
      <code>{preview.branch}</code>
      <span aria-hidden="true">→</span>
      <code>{target}</code>
      {#if preview.remotes.length > 1}
        <SelectMenu
          label={t('git_log.remote.push_to')}
          options={preview.remotes.map((remote) => ({ value: remote, label: remote }))}
          value={preview.remote}
          onPick={onRemote}
        />
      {/if}
    </p>
    {#if preview.setsUpstream}
      <p class="hint">{t('git_log.remote.push_follows', { branch: preview.branch, target })}</p>
    {/if}
    {#if preview.behind}
      <p class="warning">{t('git_log.problem.behind', { target })}</p>
    {/if}

    {#if preview.count === 0}
      <p class="hint">{t('git_log.remote.push_none')}</p>
    {:else}
      <h3>{t('git_log.remote.push_commits', { count: `${preview.count}` })}</h3>
      <ul>
        {#each preview.commits as commit (commit.id)}
          <li>
            <button
              type="button"
              class="commit"
              aria-expanded={opened === commit.id}
              onclick={() => void toggle(commit.id)}
            >
              <span class="subject">{commit.subject}</span>
              <span class="quiet">{commit.author}</span>
              <time class="quiet">{commitTime(commit.atSeconds, locale)}</time>
            </button>
            {#if opened === commit.id}
              <ul class="files">
                {#each files as file (file.path)}
                  <li><code>{file.path}</code> <GitLineCounts {file} /></li>
                {/each}
              </ul>
            {/if}
          </li>
        {/each}
      </ul>
      {#if unnamed > 0}
        <p class="hint">{t('git_log.remote.push_more', { count: `${unnamed}` })}</p>
      {/if}
    {/if}

    <div class="answers">
      <button type="button" class="view-button" bind:this={cancelButton} onclick={onClose}>
        {t('dialog.cancel')}
      </button>
      <button type="button" class="view-button push" disabled={preview.behind} onclick={onPush}>
        {t('git_log.remote.push_yes')}
      </button>
    </div>
  </div>
</div>

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 20;
    display: grid;
    place-items: center;
    background: color-mix(in srgb, var(--color-surface-ink) 70%, transparent);
  }

  .dialog {
    display: flex;
    flex-direction: column;
    gap: 10px;
    width: min(680px, calc(100vw - 48px));
    max-height: min(640px, calc(100vh - 48px));
    padding: 18px 20px;
    background: var(--color-surface-panel);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: 12px;
    box-shadow:
      0 0 0 1px color-mix(in srgb, var(--color-brand-secondary) 35%, transparent),
      0 24px 60px rgb(0 0 0 / 60%);
  }

  h2,
  h3,
  p {
    margin: 0;
  }

  h2 {
    font-size: 16px;
    color: var(--color-text-strong);
  }

  h3 {
    font-size: 12px;
    font-weight: 600;
    color: var(--color-text-muted);
  }

  .way {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    align-items: center;
  }

  code {
    font-family: var(--font-code);
    font-size: 12.5px;
    color: var(--color-text-strong);
    overflow-wrap: anywhere;
  }

  .hint,
  .quiet {
    font-size: 12.5px;
    color: var(--color-text-muted);
  }

  .warning {
    font-size: 13px;
    color: var(--color-signal-your-turn);
  }

  ul {
    min-height: 0;
    margin: 0;
    padding: 0;
    overflow-y: auto;
    list-style: none;
  }

  .commit {
    display: flex;
    gap: 10px;
    align-items: center;
    width: 100%;
    min-height: 30px;
    padding: 2px 8px;
    font: inherit;
    font-size: 12.5px;
    color: var(--color-text-normal);
    text-align: left;
    background: none;
    border: 0;
    border-radius: 6px;
    cursor: pointer;
  }

  .commit:hover,
  .commit[aria-expanded='true'] {
    background: var(--color-surface-hover);
  }

  .subject {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .quiet {
    flex: none;
  }

  .files {
    padding: 4px 8px 8px 20px;
  }

  .files li {
    display: flex;
    gap: 12px;
    padding: 2px 0;
  }

  .answers {
    display: flex;
    gap: 10px;
    justify-content: flex-end;
    margin-top: 6px;
  }

  .push {
    color: var(--color-text-strong);
    background: color-mix(in srgb, var(--color-brand-secondary) 35%, transparent);
    border-color: var(--color-brand-secondary);
  }
</style>
