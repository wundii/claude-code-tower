<script lang="ts">
  // Stands in for a conversation while it is on its way (spec 0003, LD1): the shapes of a
  // message of the user and of two answers, with a light that runs over them. It shows only
  // after a moment, so a conversation that comes at once never flickers.
  import type { Translate } from './i18n';

  let { t }: { t: Translate } = $props();
</script>

<div class="skeleton" role="status" aria-label={t('console.loading')}>
  <div class="you skeleton-bar"></div>
  <div class="answer">
    <span class="skeleton-bar" style:width="92%"></span>
    <span class="skeleton-bar" style:width="78%"></span>
    <span class="skeleton-bar" style:width="85%"></span>
    <span class="skeleton-bar" style:width="40%"></span>
  </div>
  <div class="you short skeleton-bar"></div>
  <div class="answer">
    <span class="skeleton-bar" style:width="88%"></span>
    <span class="skeleton-bar" style:width="64%"></span>
  </div>
</div>

<style>
  .skeleton {
    display: flex;
    flex-direction: column;
    gap: 18px;
    opacity: 0;
    animation: appear 200ms ease-out 180ms forwards;
  }

  @keyframes appear {
    to {
      opacity: 1;
    }
  }

  .you {
    align-self: flex-end;
    width: min(420px, 60%);
    height: 38px;
    border-radius: 10px 10px 2px 10px;
  }

  .you.short {
    width: min(260px, 40%);
  }

  .answer {
    display: flex;
    flex-direction: column;
    gap: 10px;
    width: min(720px, 85%);
  }

  .answer span {
    height: 14px;
  }
</style>
