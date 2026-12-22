<script lang="ts">
  // The parts of a line of Markdown: text, bold, italic, code, links, pictures.
  import DocumentMark from './DocumentMark.svelte';
  import { openOnCtrlClick } from './links';
  import MarkdownImage from './MarkdownImage.svelte';
  import MarkdownInline from './MarkdownInline.svelte';
  import { mergeRequestLinks } from './mergeRequestLinks';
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

  // A link to a merge request Tower can review gets a button into the review beside it.
  const reviews = mergeRequestLinks();
</script>

{#each inline as part, index (index)}{#if part.kind === 'text'}{#if streaming}<StreamingText
        text={part.text}
      />{:else}{part.text}{/if}{:else if part.kind === 'code'}<code>
      {part.text}
    </code>{:else if part.kind === 'document'}<DocumentMark
      name={part.name}
      code={part.code}
      {streaming}
    />{:else if part.kind === 'strong'}<strong>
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
    </span>{@const linked = reviews?.find(part.href)}{#if linked && reviews}<button
        type="button"
        class="review"
        title={reviews.label(linked)}
        aria-label={reviews.label(linked)}
        onclick={() => reviews.open(linked)}
      >
        <svg aria-hidden="true" width="13" height="13" viewBox="0 0 16 16" fill="none">
          <circle cx="4" cy="3.5" r="1.8" stroke="currentColor" stroke-width="1.4" /><circle
            cx="4"
            cy="12.5"
            r="1.8"
            stroke="currentColor"
            stroke-width="1.4"
          /><circle cx="12" cy="12.5" r="1.8" stroke="currentColor" stroke-width="1.4" /><path
            d="M4 5.3v5.4M12 10.7V7a2 2 0 0 0-2-2H7.5m0 0 1.6-1.6M7.5 5l1.6 1.6"
            stroke="currentColor"
            stroke-width="1.4"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      </button>{/if}{:else if part.kind === 'image'}<MarkdownImage
      source={part.source}
      description={part.description}
    />{:else}<br />{/if}{/each}

<style>
  code {
    padding: 1px var(--space-6);
    font-family: var(--font-code);
    font-size: 0.88em;
    color: var(--color-text-strong);
    background: var(--color-surface-raised);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-md);
  }

  strong {
    font-weight: var(--font-weight-bold);
    color: var(--color-text-strong);
  }

  del {
    color: var(--color-text-muted);
  }

  /* Where a link leads shows as its tooltip. Ctrl and a click opens it in the browser. */
  .link {
    color: var(--color-signal-working);
    text-decoration: underline;
    text-decoration-color: color-mix(
      in srgb,
      var(--color-signal-working) var(--tint-line),
      transparent
    );
    text-underline-offset: 3px;
  }

  /* With Ctrl held, a click opens the link: the pointer says so. */
  :global([data-link-key]) .link {
    cursor: pointer;
  }

  /* The way into the review in Tower, beside a link to a merge request. */
  .review {
    display: inline-grid;
    place-items: center;
    width: 20px;
    height: 20px;
    margin: 0 var(--space-2) 0 var(--space-4);
    padding: 0;
    color: var(--color-brand-secondary);
    vertical-align: -4px;
    cursor: pointer;
    background: color-mix(in srgb, var(--color-brand-secondary) var(--tint-hover), transparent);
    border: 1px solid color-mix(in srgb, var(--color-brand-secondary) var(--tint-line), transparent);
    border-radius: var(--radius-md);
  }

  .review:hover,
  .review:focus-visible {
    color: var(--color-text-strong);
    border-color: var(--color-brand-secondary);
    outline: none;
  }
</style>
