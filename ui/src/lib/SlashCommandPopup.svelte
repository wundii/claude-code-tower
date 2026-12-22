<script lang="ts">
  // The commands and skills that fit what the user types after a slash, above the composer.
  // The keys stay with the text field: the console moves the mark and picks.
  import Badge from './Badge.svelte';
  import type { SlashCommand } from './bridge';
  import type { Translate } from './i18n';
  import MenuItem from './MenuItem.svelte';
  import MenuPanel from './MenuPanel.svelte';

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

  let list = $state<HTMLDivElement>();

  // The marked command stays in view while the user walks through the list.
  $effect(() => {
    void active;
    list?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest' });
  });
</script>

<MenuPanel
  class="slash-commands"
  from="bottom"
  role="listbox"
  aria-label={t('console.commands.label')}
  bind:element={list}
>
  {#each commands as command, index (command.name)}
    {#snippet description()}{command.description}{/snippet}
    <!-- The keys are handled by the text field, which keeps the focus. -->
    <MenuItem
      role="option"
      tabindex={-1}
      aria-selected={index === active}
      active={index === active}
      onmousedown={(event) => event.preventDefault()}
      onclick={() => onPick(command)}
      note={command.description ? description : undefined}
    >
      <span class="line">
        <span class="command">/{command.name}</span>
        {#if command.tower}
          <Badge tone="info">{t('console.commands.tower')}</Badge>
        {/if}
        {#if command.skill}
          <Badge tone="info">{t('console.commands.skill')}</Badge>
        {/if}
        {#if command.terminal}
          <Badge tone="info">{t('terminal.open')}</Badge>
        {/if}
      </span>
    </MenuItem>
  {/each}
</MenuPanel>

<style>
  /* Above the composer. The panel is the first thing this component draws, so there is no
     element of its own to hang the rule on. */
  :global(.slash-commands) {
    position: absolute;
    right: 28px;
    bottom: calc(100% + 8px);
    left: 28px;
    z-index: 4;
    max-width: 720px;
    max-height: 264px;
  }

  .line {
    display: inline-flex;
    gap: var(--space-10);
    align-items: center;
  }

  .command {
    font-family: var(--font-code);
  }
</style>
