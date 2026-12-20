<script lang="ts">
  // Many things to choose from, several at once, with a field to find them by.
  import Checkbox from './Checkbox.svelte';
  import type { Translate } from './i18n';

  let {
    label,
    search,
    choices,
    chosen,
    nothing,
    onSearch,
    onToggle,
    t,
  }: {
    /** What is searched for, for a screen reader. */
    label: string;
    search: string;
    choices: { value: string; label: string; hint?: string }[];
    chosen: string[];
    /** What stands there without any choice. */
    nothing: string;
    onSearch: (text: string) => void;
    onToggle: (value: string) => void;
    t: Translate;
  } = $props();
</script>

<input
  type="search"
  aria-label={label}
  placeholder={t('git_log.filter.find')}
  value={search}
  oninput={(event) => onSearch(event.currentTarget.value)}
/>
<ul>
  {#each choices as choice (choice.value)}
    <li>
      <label title={choice.hint ?? choice.label}>
        <Checkbox checked={chosen.includes(choice.value)} onChange={() => onToggle(choice.value)} />
        <span>{choice.label}</span>
      </label>
    </li>
  {:else}
    <li class="nothing">{nothing}</li>
  {/each}
</ul>

<style>
  input[type='search'] {
    flex: none;
    box-sizing: border-box;
    width: 100%;
    height: 30px;
    padding: 0 var(--space-10);
    font: inherit;
    font-size: var(--font-size-sm);
    color: var(--color-text-strong);
    background: var(--color-surface-panel);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-md);
  }

  ul {
    min-height: 0;
    margin: 0;
    padding: 0;
    overflow-y: auto;
    list-style: none;
  }

  label {
    display: flex;
    gap: var(--space-8);
    align-items: center;
    min-height: 28px;
    padding: 0 var(--space-6);
    font-size: var(--font-size-sm);
    color: var(--color-text-strong);
    border-radius: var(--radius-md);
    cursor: pointer;
  }

  label:hover {
    background: var(--color-surface-hover);
  }

  label span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .nothing {
    padding: var(--space-6);
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
  }
</style>
