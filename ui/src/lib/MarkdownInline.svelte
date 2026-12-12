<script lang="ts">
  // The parts of a line of Markdown: text, bold, italic, code, links, pictures.
  import { openOnCtrlClick } from './links';
  import MarkdownImage from './MarkdownImage.svelte';
  import MarkdownInline from './MarkdownInline.svelte';
  import StreamingText from './StreamingText.svelte';
  import type { Inline } from './markdown';

  let {
    inline,
    streaming = false,
  }: {
    inline: Inline[];
    /** The text is still being written: its words fade in. */
    streaming?: boolean;
  } = $props();
</script>

{#each inline as part, index (index)}{#if part.kind === 'text'}{#if streaming}<StreamingText
        text={part.text}
      />{:else}{part.text}{/if}{:else if part.kind === 'code'}<code>
      {part.text}
    </code>{:else if part.kind === 'strong'}<strong>
      <MarkdownInline inline={part.inline} {streaming} />
    </strong>{:else if part.kind === 'emphasis'}<em>
      <MarkdownInline inline={part.inline} {streaming} />
    </em>{:else if part.kind === 'strike'}<del>
      <MarkdownInline inline={part.inline} {streaming} />
    </del>{:else if part.kind === 'link'}<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions --><span
      class="link"
      title={part.href}
      onclick={(event) => openOnCtrlClick(event, part.href)}
    >
      <MarkdownInline inline={part.inline} {streaming} />
    </span>{:else if part.kind === 'image'}<MarkdownImage
      source={part.source}
      description={part.description}
    />{:else}<br />{/if}{/each}

<style>
  code {
    padding: 1px 6px;
    font-family: var(--font-code);
    font-size: 0.88em;
    color: var(--color-text-strong);
    background: var(--color-surface-raised);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: 5px;
  }

  strong {
    font-weight: 700;
    color: var(--color-text-strong);
  }

  del {
    color: var(--color-text-muted);
  }

  /* Where a link leads shows as its tooltip. Ctrl and a click opens it in the browser. */
  .link {
    color: var(--color-signal-working);
    text-decoration: underline;
    text-decoration-color: color-mix(in srgb, var(--color-signal-working) 50%, transparent);
    text-underline-offset: 3px;
  }

  /* With Ctrl held, a click opens the link: the pointer says so. */
  :global([data-link-key]) .link {
    cursor: pointer;
  }
</style>
