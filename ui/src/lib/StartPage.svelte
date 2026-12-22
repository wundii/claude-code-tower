<script lang="ts">
  // The page behind a window in which no session is chosen: a question, a departure board
  // and, below it, what Tower has to report right after its start. Nothing to report: the
  // board says "boarding", and the page stays calm.
  import Button from './Button.svelte';
  import DepartureBoard from './DepartureBoard.svelte';
  import FunFact from './FunFact.svelte';
  import type { Translate } from './i18n';
  import { boardWords, type NewsAction, type StartNews } from './startNews';

  let {
    news,
    t,
    onMergeRequests,
    onUpdate,
    onClaudeUpdate,
  }: {
    news: StartNews[];
    t: Translate;
    onMergeRequests: (path: string) => void;
    onUpdate: () => void;
    /** The user wants Claude Code to update itself. */
    onClaudeUpdate: () => void;
  } = $props();

  /** How long a button says that its command was copied. */
  const COPIED_MS = 1500;
  /** The widest word the board can say: its rows have that many flaps. */
  const WIDTH = 15;

  /** The row whose command was just copied. */
  let copied = $state<string | null>(null);

  const words = $derived(boardWords(news));

  async function act(id: string, action: NewsAction) {
    if (action.kind === 'mergeRequests') onMergeRequests(action.path);
    else if (action.kind === 'update') onUpdate();
    else if (action.kind === 'claudeUpdate') onClaudeUpdate();
    else {
      await navigator.clipboard.writeText(action.command);
      copied = id;
      setTimeout(() => {
        if (copied === id) copied = null;
      }, COPIED_MS);
    }
  }

  function label(id: string, action: NewsAction): string {
    if (action.kind === 'mergeRequests') return t('start_page.show');
    if (action.kind === 'update') return t('footer.update_news');
    if (action.kind === 'claudeUpdate') {
      return action.retry ? t('start_page.claude.retry') : t('start_page.claude.update');
    }
    return copied === id ? t('console.code.copied') : t('console.code.copy');
  }
</script>

<div class="start-page">
  <div class="top">
    <h2>{t('console.empty.title')}</h2>
    <p class="hint">{t('console.empty.hint')}</p>
    <DepartureBoard {t} news={words} width={WIDTH} />
  </div>
  <div class="below">
    {#if news.length > 0}
      <ul>
        {#each news as { id, tone, title, detail, code, busy, action } (id)}
          <li aria-busy={busy}>
            <i class="lamp {tone}" class:busy></i>
            <div class="text">
              <b>{title}</b>
              <span class:code title={detail}>{detail}</span>
            </div>
            {#if action}
              <Button
                tone={copied === id ? 'success' : undefined}
                disabled={busy}
                onclick={() => void act(id, action)}
              >
                {label(id, action)}
              </Button>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
    <FunFact {t} />
  </div>
</div>

<style>
  /* The board stands in the middle whatever there is to report: the news grow below it. */
  .start-page {
    display: grid;
    grid-template-rows: 1fr auto 1fr;
    gap: var(--space-24);
    justify-items: center;
    width: min(520px, 100% - 48px);
    height: 100%;
    padding: var(--space-24) 0;
    overflow-y: auto;
  }

  .top {
    grid-row: 2;
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
  }

  .below {
    grid-row: 3;
    display: flex;
    flex-direction: column;
    gap: var(--space-24);
    align-items: center;
    width: 100%;
  }

  /* Set like the wordmark. */
  h2 {
    padding-right: var(--space-4);
    margin: 0;
    font-size: var(--font-size-2xl);
    font-style: italic;
    font-weight: var(--font-weight-display);
    letter-spacing: -0.02em;
    color: transparent;
    background: linear-gradient(
      90deg,
      var(--color-brand-primary),
      var(--color-brand-primary-end) 60%,
      var(--color-brand-highlight)
    );
    background-clip: text;
  }

  .hint {
    margin: var(--space-4) 0 var(--space-24);
    color: var(--color-text-muted);
  }

  ul {
    display: flex;
    flex-direction: column;
    gap: var(--space-6);
    width: 100%;
    padding: 0;
    margin: 0;
    list-style: none;
  }

  li {
    display: flex;
    gap: var(--space-10);
    align-items: center;
    padding: var(--space-8) var(--space-8) var(--space-8) var(--space-12);
    background: color-mix(in srgb, var(--color-surface-panel) var(--tint-strong), transparent);
    border: 1px solid var(--color-surface-line);
    border-radius: var(--radius-lg);
  }

  .text {
    flex: 1;
    min-width: 0;
    text-align: left;
  }

  .text b,
  .text span {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .text b {
    font-weight: var(--font-weight-strong);
    color: var(--color-text-strong);
  }

  .text span {
    font-size: var(--font-size-sm);
    color: var(--color-text-faint);
  }

  .text .code {
    font-family: var(--font-code);
    font-size: var(--font-size-xs);
    color: var(--color-text-muted);
    user-select: text;
  }

  .lamp {
    flex: none;
    width: 8px;
    height: 8px;
    background: currentcolor;
    border-radius: var(--radius-full);
    box-shadow: var(--glow-sm) currentcolor;
  }

  .action {
    color: var(--color-signal-your-turn);
  }

  .tight {
    color: var(--color-signal-needs-you);
  }

  .info {
    color: var(--color-feedback-info);
  }

  .done {
    color: var(--color-signal-done);
  }

  /* It pulses while what the row reports is under way. */
  .lamp.busy {
    animation: blink var(--motion-pulse) ease-in-out infinite;
  }

  @keyframes blink {
    50% {
      opacity: var(--opacity-disabled);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .lamp.busy {
      animation: none;
    }
  }
</style>
