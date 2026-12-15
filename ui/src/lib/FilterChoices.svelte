<script lang="ts">
  // Many things to choose from, several at once, with a field to find them by.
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
        <input
          type="checkbox"
          checked={chosen.includes(choice.value)}
          onchange={() => onToggle(choice.value)}
        />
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
    padding: 0 10px;
    font: inherit;
    font-size: 12.5px;
    color: var(--color-text-strong);
    background: var(--color-surface-panel);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: 7px;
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
    gap: 8px;
    align-items: center;
    min-height: 28px;
    padding: 0 6px;
    font-size: 12.5px;
    color: var(--color-text-strong);
    border-radius: 5px;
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

  input[type='checkbox'] {
    flex: none;
    margin: 0;
    accent-color: var(--color-brand-primary);
  }

  .nothing {
    padding: 6px;
    font-size: 12.5px;
    color: var(--color-text-muted);
  }
</style>
