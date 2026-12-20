<script lang="ts">
  // One page of a PDF. It is drawn once it comes near the part of the list that is seen, and
  // let go when it is far away: a long document would not fit into memory otherwise.
  import { openLink } from './links';
  import type { PageLink, PdfDocument } from './pdfDocument';

  let {
    pdf,
    number,
    width,
    height,
    scroller,
    plain = false,
    onPage = () => {},
  }: {
    pdf: PdfDocument;
    number: number;
    /** How large it is drawn, in CSS pixels. */
    width: number;
    height: number;
    /** What the page scrolls in. */
    scroller?: HTMLElement | undefined;
    /** Only the picture of the page: no words to mark and no links. */
    plain?: boolean;
    /** A link on the page leads to another page. */
    onPage?: (page: number) => void;
  } = $props();

  /** How far outside of sight a page is drawn already. */
  const AHEAD = '400px 0px';

  let holder = $state<HTMLDivElement>();
  let sheet = $state<HTMLDivElement>();
  let words = $state<HTMLDivElement>();
  let near = $state(false);
  let links = $state.raw<PageLink[]>([]);

  $effect(() => {
    if (!holder) return;
    if (typeof IntersectionObserver === 'undefined') {
      near = true;
      return;
    }

    const observer = new IntersectionObserver(
      (seen) => {
        near = seen.at(-1)?.isIntersecting ?? false;
      },
      { root: scroller ?? null, rootMargin: AHEAD },
    );
    observer.observe(holder);

    return () => observer.disconnect();
  });

  // The old picture stays, stretched, until the new one is there.
  $effect(() => {
    const place = sheet;
    if (!place) return;
    if (!near) {
      place.replaceChildren();
      return;
    }

    const canvas = document.createElement('canvas');
    const drawing = pdf.draw(number, canvas, width);
    let wanted = true;
    drawing.done.then(
      () => {
        if (wanted) place.replaceChildren(canvas);
      },
      // A page that is damaged stays white; the others can still be read.
      () => undefined,
    );

    return () => {
      wanted = false;
      drawing.cancel();
    };
  });

  $effect(() => {
    if (!near || !words) return;

    const writing = pdf.writeText(number, words, width);
    writing.done.catch(() => undefined);

    return () => writing.cancel();
  });

  $effect(() => {
    if (!near || plain) return;

    let wanted = true;
    pdf.links(number).then(
      (found) => {
        if (wanted) links = found;
      },
      () => undefined,
    );

    return () => {
      wanted = false;
    };
  });

  function follow(event: MouseEvent, link: PageLink) {
    event.preventDefault();
    if (link.address !== null) openLink(link.address);
    else if (link.page !== null) onPage(link.page);
  }
</script>

<div class="page" bind:this={holder} style:width="{width}px" style:height="{height}px">
  <div class="sheet" bind:this={sheet}></div>
  {#if near && !plain}
    <div class="words" bind:this={words}></div>
    {#each links as link, index (index)}
      <a
        href={link.address ?? `#${link.page}`}
        title={link.address}
        aria-label={link.address ?? `${link.page}`}
        style:left="{link.left * 100}%"
        style:top="{link.top * 100}%"
        style:width="{link.width * 100}%"
        style:height="{link.height * 100}%"
        onclick={(event) => follow(event, link)}
      ></a>
    {/each}
  {/if}
</div>

<style>
  .page {
    position: relative;
    flex: none;
    overflow: hidden;
    background: #fff;
  }

  .sheet,
  .sheet :global(canvas) {
    display: block;
    width: 100%;
    height: 100%;
  }

  a {
    position: absolute;
    z-index: 2;
    border-radius: var(--radius-xs);
  }

  a:hover {
    background: color-mix(in srgb, var(--color-brand-secondary) var(--tint-soft), transparent);
  }

  /* The words lie unseen over the picture of the page, each where it is drawn. pdf.js sets
     the variables of each span. */
  .words {
    --scale-round-x: 1px;
    --scale-round-y: 1px;
    --min-font-size: 1;
    --text-scale-factor: calc(var(--total-scale-factor) * var(--min-font-size));
    --min-font-size-inv: calc(1 / var(--min-font-size));

    position: absolute;
    inset: 0;
    overflow: clip;
    line-height: 1;
    text-align: initial;
    text-size-adjust: none;
    transform-origin: 0 0;
  }

  .words :global(:is(span, br)) {
    position: absolute;
    color: transparent;
    white-space: pre;
    cursor: text;
    transform-origin: 0% 0%;
    -webkit-user-select: text;
    user-select: text;
  }

  .words :global(> :not(.markedContent)),
  .words :global(.markedContent span:not(.markedContent)) {
    --font-height: 0;
    --scale-x: 1;
    --rotate: 0deg;

    z-index: 1;
    font-size: calc(var(--text-scale-factor) * var(--font-height));
    transform: rotate(var(--rotate)) scaleX(var(--scale-x)) scale(var(--min-font-size-inv));
  }

  .words :global(.markedContent) {
    display: contents;
  }

  .words :global(::selection) {
    color: transparent;
    background: color-mix(in srgb, var(--color-brand-secondary) var(--tint-line), transparent);
  }
</style>
