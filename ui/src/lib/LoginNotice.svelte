<script lang="ts">
  // The notice in a conversation that Claude Code is not logged in any more (spec 0003): what
  // to do, the command that logs in again with a button that copies it, and what Claude
  // Code said.
  import type { Translate } from './i18n';

  let { reason, command, t }: { reason: string; command: string; t: Translate } = $props();

  /** How long the button says that the command was copied. */
  const COPIED_MS = 1500;

  let copied = $state(false);

  async function copy() {
    await navigator.clipboard.writeText(command);

    copied = true;
    setTimeout(() => (copied = false), COPIED_MS);
  }
</script>

<div class="notice" role="status">
  <p>{t('console.notice.login_needed')}</p>
  <div class="command">
    <code>{command}</code>
    <button type="button" class:copied onclick={() => void copy()}>
      {copied ? t('console.code.copied') : t('console.code.copy')}
    </button>
  </div>
  <p class="reason">{t('console.notice.login_reason', { reason })}</p>
</div>

<style>
  .notice {
    padding: 12px 14px;
    color: var(--color-text-normal);
    border: 1px dashed var(--color-feedback-error);
    border-radius: 6px;
  }

  p {
    margin: 0;
  }

  .command {
    display: flex;
    gap: 8px;
    align-items: center;
    padding: 6px 6px 6px 11px;
    margin: 9px 0;
    background: var(--color-surface-ink);
    border: 1px solid var(--color-surface-line);
    border-radius: 7px;
  }

  code {
    flex: 1;
    min-width: 0;
    overflow-x: auto;
    font-family: var(--font-code);
    font-size: 0.87em;
    color: var(--color-text-strong);
    white-space: nowrap;
    user-select: text;
  }

  button {
    flex: none;
    padding: 3px 9px;
    font: inherit;
    font-size: 0.85em;
    color: var(--color-text-normal);
    cursor: pointer;
    background: transparent;
    border: 1px solid var(--color-surface-line-strong);
    border-radius: 7px;
  }

  button:hover {
    background: var(--color-surface-hover);
  }

  button.copied {
    color: var(--color-feedback-success);
  }

  .reason {
    font-size: 0.87em;
    color: var(--color-text-faint);
    overflow-wrap: anywhere;
  }
</style>
