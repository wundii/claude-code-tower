<script lang="ts" module>
  /** The fact shown last, so the next one is another. */
  let lastFact = '';
</script>

<script lang="ts">
  // Something worth knowing, under a departure board: another one each time it is shown.
  import { untrack } from 'svelte';
  import type { Translate } from './i18n';

  let { t }: { t: Translate } = $props();

  // Picked once: it does not change its mind while it stands there.
  const fact = untrack(() => {
    const facts = t('console.fresh.facts').split('|');
    const others = facts.filter((one) => one !== lastFact);
    const from = others.length > 0 ? others : facts;
    return from[Math.floor(Math.random() * from.length)] ?? '';
  });
  lastFact = fact;
</script>

<p class="fact"><b>{t('console.fresh.title')}</b>{fact}</p>

<style>
  p {
    max-width: min(440px, 80%);
    margin: 0;
    font-size: var(--font-size-md);
    color: var(--color-text-faint);
    text-align: center;
  }

  b {
    display: block;
    font-weight: var(--font-weight-strong);
    color: var(--color-text-muted);
  }
</style>
