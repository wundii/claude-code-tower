<script lang="ts">
  // The name of a skill or a command in the conversation, so that it stands out from what
  // was said to it. A skill of a plugin is named `plugin:skill`: what it is comes first to
  // the eye, where it is from stays in the background.
  import Badge from './Badge.svelte';

  let {
    name,
    skill = true,
    slash = false,
    title,
  }: {
    /** Without the slash. */
    name: string;
    /** A skill has a sign before its name, a command of Claude Code has none. */
    skill?: boolean;
    /** The name stands as it was typed, with the slash. */
    slash?: boolean;
    /** What it does. */
    title?: string;
  } = $props();

  const cut = $derived(name.lastIndexOf(':') + 1);
</script>

<!-- Written without a blank, so that the name is copied as it was typed. -->
<Badge class="skill" tone="info" code {title}>
  {#if skill}<svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12">
      <path d="M6 .8 7.3 4.7 11.2 6 7.3 7.3 6 11.2 4.7 7.3 .8 6 4.7 4.7Z" fill="currentColor" />
    </svg>{/if}<span class="name">
    {#if slash}<span class="from">/</span>{/if}{#if cut > 0}<span class="from">
        {name.slice(0, cut)}
      </span>{/if}<b>{name.slice(cut)}</b>
  </span>
</Badge>

<style>
  /* A long name is cut at its end. */
  .name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .from {
    color: var(--color-text-muted);
  }

  b {
    font-weight: var(--font-weight-strong);
  }
</style>
