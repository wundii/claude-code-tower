<script lang="ts">
  // The name of a skill or a command in the conversation, so that it stands out from what
  // was said to it. A skill of a plugin is named `plugin:skill`: what it is comes first to
  // the eye, where it is from stays in the background.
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
<span class="skill" {title}>
  {#if skill}<svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12">
      <path d="M6 .8 7.3 4.7 11.2 6 7.3 7.3 6 11.2 4.7 7.3 .8 6 4.7 4.7Z" fill="currentColor" />
    </svg>{/if}{#if slash}<span class="from">/</span>{/if}{#if cut > 0}<span class="from">
      {name.slice(0, cut)}
    </span>{/if}<b>{name.slice(cut)}</b>
</span>

<style>
  .skill {
    display: inline-flex;
    align-items: center;
    max-width: 100%;
    padding: 0 var(--space-8);
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    line-height: 20px;
    color: var(--color-brand-highlight);
    white-space: nowrap;
    background: color-mix(in srgb, var(--color-brand-highlight) var(--tint-hover), transparent);
    border: 1px solid color-mix(in srgb, var(--color-brand-highlight) var(--tint-line), transparent);
    border-radius: var(--radius-full);
  }

  svg {
    flex: none;
    margin-right: var(--space-6);
  }

  .from {
    color: color-mix(in srgb, var(--color-brand-highlight) 65%, var(--color-text-muted));
  }

  b {
    overflow: hidden;
    font-weight: var(--font-weight-strong);
    text-overflow: ellipsis;
  }
</style>
