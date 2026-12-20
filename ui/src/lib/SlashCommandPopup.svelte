<script lang="ts">
  // The commands and skills that fit what the user types after a slash, above the composer.
  // The keys stay with the text field: the console moves the mark and picks.
  import type { SlashCommand } from './bridge';
  import type { Translate } from './i18n';

  let {
    commands,
    active,
    t,
    onPick,
  }: {
    commands: SlashCommand[];
    /** The index of the marked command. */
    active: number;
    t: Translate;
    onPick: (command: SlashCommand) => void;
  } = $props();

  let list = $state<HTMLElement>();

  // The marked command stays in view while the user walks through the list.
  $effect(() => {
    void active;
    list?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest' });
  });
</script>

<ul class="popup" role="listbox" aria-label={t('console.commands.label')} bind:this={list}>
  {#each commands as command, index (command.name)}
    <!-- The keys are handled by the text field, which keeps the focus. -->
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <li
      role="option"
      aria-selected={index === active}
      class:active={index === active}
      onmousedown={(event) => event.preventDefault()}
      onclick={() => onPick(command)}
    >
      <span class="command">/{command.name}</span>
      {#if command.skill}
        <span class="skill">{t('console.commands.skill')}</span>
      {/if}
      {#if command.terminal}
        <span class="skill terminal">{t('terminal.open')}</span>
      {/if}
      {#if command.description}
        <span class="description">{command.description}</span>
      {/if}
    </li>
  {/each}
</ul>

<style>
  .popup {
    position: absolute;
    right: 28px;
    bottom: calc(100% + 8px);
    left: 28px;
    z-index: 4;
    max-width: 720px;
    max-height: 264px;
    margin: 0;
    padding: var(--space-6);
    overflow-y: auto;
    list-style: none;
    background: var(--color-surface-raised);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-lg);
    box-shadow:
      0 0 0 1px color-mix(in srgb, var(--color-brand-secondary) var(--tint-selected), transparent),
      0 -12px 30px color-mix(in srgb, var(--color-surface-ink) var(--tint-strong), transparent),
      0 0 24px color-mix(in srgb, var(--color-brand-secondary) var(--tint-selected), transparent);
  }

  li {
    display: flex;
    align-items: baseline;
    gap: var(--space-10);
    padding: var(--space-6) var(--space-10);
    border-radius: var(--radius-md);
    cursor: pointer;
  }

  li:hover {
    background: var(--color-surface-hover);
  }

  li.active {
    background: color-mix(in srgb, var(--color-brand-secondary) var(--tint-selected), transparent);
  }

  .command {
    flex: none;
    font-family: var(--font-code);
    font-size: var(--font-size-md);
    color: var(--color-text-strong);
  }

  .skill {
    flex: none;
    padding: 0 var(--space-8);
    font-size: var(--font-size-xs);
    color: var(--color-brand-highlight);
    border: 1px solid color-mix(in srgb, var(--color-brand-highlight) var(--tint-line), transparent);
    border-radius: var(--radius-full);
  }

  .terminal {
    color: var(--color-brand-secondary-end);
    border-color: color-mix(
      in srgb,
      var(--color-brand-secondary-end) var(--tint-line),
      transparent
    );
  }

  .description {
    min-width: 0;
    overflow: hidden;
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
