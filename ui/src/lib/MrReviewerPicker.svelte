<script lang="ts">
  // The reviewers of a merge request (spec 0027, A1): those it has, each to be removed, and
  // a search among the members of the project to add more, the user too. Each click is
  // written at once.
  import Button from './Button.svelte';
  import DialogFrame from './DialogFrame.svelte';
  import type { ForgeUser } from './bridge';
  import type { Translate } from './i18n';
  import type { MrReviewState } from './mrReview.svelte';

  let {
    state: review,
    t,
    onClose,
  }: { state: MrReviewState; t: Translate; onClose: () => void } = $props();

  let search = $state('');
  const reviewers = $derived(review.review?.reviewers ?? []);
  const names = $derived(reviewers.map((reviewer) => reviewer.user.user));
  const found = $derived(review.members.filter((member) => !names.includes(member.user)));

  // The members are asked for a little after typing stopped.
  $effect(() => {
    const text = search;
    const timer = setTimeout(() => void review.searchMembers(text), 250);
    return () => clearTimeout(timer);
  });

  function nameOf(user: { user: string; name?: string | null }): string {
    const name = user.name ? `${user.name} (@${user.user})` : `@${user.user}`;
    return user.user === review.review?.me ? `${name} · ${t('mr.reviewers.you')}` : name;
  }

  function add(member: ForgeUser) {
    void review.setReviewers([...names, member.user]);
  }

  function remove(user: string) {
    void review.setReviewers(names.filter((name) => name !== user));
  }
</script>

<DialogFrame
  name="mr-reviewers"
  step="m"
  title={t('mr.reviewers.title', { reference: review.review?.reference ?? '' })}
  {t}
  {onClose}
>
  {#snippet head()}
    <!-- svelte-ignore a11y_autofocus -->
    <input
      class="search"
      type="search"
      bind:value={search}
      autofocus
      aria-label={t('mr.reviewers.search')}
      placeholder={t('mr.reviewers.search')}
    />
  {/snippet}

  <div class="content">
    <h3>{t('mr.reviewers.current')}</h3>
    <ul>
      {#each reviewers as reviewer (reviewer.user.user)}
        <li>
          <span class="name">{nameOf(reviewer.user)}</span>
          {#if reviewer.approved}<span class="approved">✓ {t('mr.reviewer.approved')}</span>{/if}
          <Button
            size="sm"
            icon
            label={t('mr.reviewers.remove', { name: nameOf(reviewer.user) })}
            disabled={review.writing}
            onclick={() => remove(reviewer.user.user)}
          >
            <svg aria-hidden="true" width="12" height="12" viewBox="0 0 14 14" fill="none">
              <path d="M3 7h8" stroke="currentColor" stroke-width="1.6" />
            </svg>
          </Button>
        </li>
      {:else}
        <li class="none">{t('mr.no_reviewers')}</li>
      {/each}
    </ul>

    <h3>{t('mr.reviewers.found')}</h3>
    <ul>
      {#each found as member (member.user)}
        <li>
          <span class="name">{nameOf(member)}</span>
          <Button
            size="sm"
            icon
            label={t('mr.reviewers.add', { name: nameOf(member) })}
            disabled={review.writing}
            onclick={() => add(member)}
          >
            <svg aria-hidden="true" width="12" height="12" viewBox="0 0 14 14" fill="none">
              <path d="M3 7h8M7 3v8" stroke="currentColor" stroke-width="1.6" />
            </svg>
          </Button>
        </li>
      {:else}
        <li class="none">{t('mr.reviewers.none_found')}</li>
      {/each}
    </ul>
  </div>

  {#snippet actions()}
    <Button size="lg" onclick={onClose}>{t('mr.reviewers.done')}</Button>
  {/snippet}
</DialogFrame>

<style>
  .search {
    box-sizing: border-box;
    width: 100%;
    padding: var(--space-8) var(--space-10);
    font: inherit;
    color: var(--color-text-strong);
    background: var(--color-surface-ink);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-md);
  }

  .search:focus {
    border-color: var(--color-brand-primary);
    outline: none;
  }

  .content {
    padding: var(--space-12) var(--space-16) var(--space-16) var(--space-20);
    overflow: auto;
  }

  h3 {
    margin: var(--space-10) 0 var(--space-6);
    font-size: var(--font-size-sm);
    font-weight: var(--font-weight-strong);
    color: var(--color-text-muted);
    text-transform: uppercase;
    letter-spacing: 0.06em;
  }

  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: flex;
    gap: var(--space-10);
    align-items: center;
    padding: var(--space-4) 0;
  }

  .name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    color: var(--color-text-normal);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .approved {
    font-size: var(--font-size-sm);
    color: var(--color-feedback-success);
  }

  .none {
    color: var(--color-text-muted);
  }
</style>
