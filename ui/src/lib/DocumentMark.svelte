<script lang="ts">
  // The name of a page, a PDF or a Markdown file in an answer (spec 0042). If there is such a
  // file, the name and a small sign behind it are a button that opens it: the page in the
  // browser, the others in their viewer. Otherwise the name stands there as it would without
  // this.
  import { documentLinks } from './documentLinks';

  let {
    name,
    code = false,
    streaming = false,
  }: {
    name: string;
    /** The name is set as code: it stands in the box of code. */
    code?: boolean;
    /** The text is still being written: nothing is looked for yet. */
    streaming?: boolean;
  } = $props();

  const links = documentLinks();
  const found = $derived(links && !streaming ? links.find(name).catch(() => null) : null);
</script>

{#snippet plain()}{#if code}<code>{name}</code>{:else}{name}{/if}{/snippet}

{#if found && links}{#await found}{@render plain()}{:then document}{#if document}<button
        type="button"
        class="document"
        class:code
        title={links.label(document)}
        aria-label="{name}: {links.label(document)}"
        onclick={() => links.open(document)}
      >
        {name}<svg aria-hidden="true" width="13" height="13" viewBox="0 0 16 16" fill="none">
          {#if document.kind === 'page'}<circle
              cx="8"
              cy="8"
              r="6.2"
              stroke="currentColor"
              stroke-width="1.4"
            /><path
              d="M1.8 8h12.4M8 1.8c2 1.9 2.9 3.9 2.9 6.2S10 12.3 8 14.2C6 12.3 5.1 10.3 5.1 8S6 3.7 8 1.8z"
              stroke="currentColor"
              stroke-width="1.4"
            />{:else if document.kind === 'markdown'}<path
              d="M1.8 4h12.4v8H1.8z"
              stroke="currentColor"
              stroke-width="1.4"
              stroke-linejoin="round"
            /><path
              d="M4.2 10V6.2l1.8 2 1.8-2V10M11.2 6.2V10m-1.5-1.5 1.5 1.5 1.5-1.5"
              stroke="currentColor"
              stroke-width="1.2"
              stroke-linecap="round"
              stroke-linejoin="round"
            />{:else}<path
              d="M4 1.8h5.2L12.6 5v9.2H4z"
              stroke="currentColor"
              stroke-width="1.4"
              stroke-linejoin="round"
            /><path
              d="M9 2v3.2h3.4M6.2 8.4h3.8M6.2 11h3.8"
              stroke="currentColor"
              stroke-width="1.4"
              stroke-linecap="round"
              stroke-linejoin="round"
            />{/if}
        </svg>
      </button>{:else}{@render plain()}{/if}{/await}{:else}{@render plain()}{/if}

<style>
  /* The box of code, as `MarkdownInline` draws it: a name looks the same with and without
     its sign. */
  code,
  .document.code {
    padding: 1px var(--space-6);
    font-family: var(--font-code);
    font-size: 0.88em;
    color: var(--color-text-strong);
    background: var(--color-surface-raised);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-md);
  }

  /* Name and sign are one button that stands in the line like the text around it. A long
     path breaks inside it. */
  .document {
    display: inline-block;
    max-width: 100%;
    padding: 0;
    margin: 0;
    font: inherit;
    color: inherit;
    text-align: left;
    overflow-wrap: anywhere;
    cursor: pointer;
    background: none;
    border: 0;
    transition: border-color var(--motion-fast) var(--ease);
  }

  svg {
    display: inline;
    margin-left: var(--space-4);
    color: var(--color-text-muted);
    vertical-align: -2px;
    transition: color var(--motion-fast) var(--ease);
  }

  .document:hover svg,
  .document:focus-visible svg {
    color: var(--color-brand-primary);
  }

  .document.code:hover,
  .document.code:focus-visible {
    border-color: var(--color-brand-primary);
  }
</style>
