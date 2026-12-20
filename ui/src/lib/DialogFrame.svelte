<script lang="ts">
  // The frame all dialogs share (spec 0030): a panel at the right edge over the full height,
  // with Tower's line of colours at its left edge, where it can be dragged wider. It takes
  // care of the window behind it, of Escape and of the keyboard.
  import type { Snippet } from 'svelte';
  import { keepTabInside, returnFocus } from './dialogFocus';
  import {
    DIALOG_FREE,
    DIALOG_MIN,
    DialogWidth,
    keptDialogLayout,
    type DialogStep,
  } from './dialogLayout.svelte';
  import type { Translate } from './i18n';
  import { slideFromRight, veil } from './motion';
  import Splitter from './Splitter.svelte';

  let {
    name,
    step,
    title,
    t,
    onClose,
    onEscape = onClose,
    head,
    hints,
    actions,
    children,
  }: {
    /** What the dialog's width is kept under. */
    name: string;
    /** How much room the dialog starts with. */
    step: DialogStep;
    title: string;
    t: Translate;
    onClose: () => void;
    /** For a dialog in which Escape does something else first. */
    onEscape?: () => void;
    /** Tabs, fields and switches, after the title. */
    head?: Snippet;
    /** What the keys do, at the bottom left. */
    hints?: Snippet;
    /** The buttons that carry something out, at the bottom right. */
    actions?: Snippet;
    children: Snippet;
  } = $props();

  let dialog = $state<HTMLDivElement>();
  let windowWidth = $state(window.innerWidth);
  let whole = $state(false);
  /** Whether a question lies above this dialog. It gets the keys. */
  let covered = false;

  // Name and step of a dialog never change while it is open.
  // svelte-ignore state_referenced_locally
  const width = new DialogWidth(name, step, keptDialogLayout());
  const shown = $derived(width.within(windowWidth));
  const growsWhole = $derived(step !== 'm');

  returnFocus();

  // Every dialog lies over the whole window, wherever it is used: hung into the panel it
  // comes from, it would stay inside the panel's layer and be cut off at its edges.
  // Svelte would no longer find it there, so it goes again by itself, after its way out.
  function toBody(node: HTMLElement) {
    document.body.append(node);
    return () => node.remove();
  }

  // A dialog without a place to start from has the keyboard itself.
  $effect(() => {
    if (!dialog?.contains(document.activeElement)) dialog?.focus({ preventScroll: true });
  });

  // Looked at in the capture phase: the question is gone once it had the key.
  function onKeydownFirst() {
    covered = document.querySelector('[role="alertdialog"]') !== null;
  }

  function onKeydown(event: KeyboardEvent) {
    if (covered) return;

    if (event.key === 'Escape' && !event.defaultPrevented) {
      event.preventDefault();
      onEscape();
      return;
    }
    keepTabInside(event, dialog);
  }

  function onHeadDoubleClick(event: MouseEvent) {
    const onControl = event.target instanceof Element && event.target.closest('button, input');
    if (growsWhole && !onControl) whole = !whole;
  }
</script>

<svelte:window
  bind:innerWidth={windowWidth}
  onkeydowncapture={onKeydownFirst}
  onkeydown={onKeydown}
/>

<div class="beside" {@attach toBody}>
  <!-- A click on the window beside the dialog closes it, like Escape. -->
  <div
    class="veil dialog-behind"
    role="presentation"
    onclick={onClose}
    transition:veil={{ duration: 240 }}
  ></div>
  <div
    class="dialog dialog-line"
    transition:slideFromRight={{ duration: 240 }}
    class:whole
    style:width={whole ? '100%' : `${shown}px`}
    role="dialog"
    aria-modal="true"
    aria-label={title}
    tabindex="-1"
    bind:this={dialog}
  >
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <header ondblclick={onHeadDoubleClick}>
      <h2 {title}>{title}</h2>
      <div class="head">{@render head?.()}</div>
      {#if growsWhole}
        <button
          type="button"
          class="sign"
          title={t('dialog.whole')}
          aria-label={t('dialog.whole')}
          aria-pressed={whole}
          onclick={() => (whole = !whole)}
        >
          <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none">
            <path
              d={whole ? 'M6 2v4H2M8 12V8h4' : 'M8.5 2H12v3.5M5.5 12H2V8.5M12 2L8 6M2 12l4-4'}
              stroke="currentColor"
              stroke-width="1.5"
            />
          </svg>
        </button>
      {/if}
      <button
        type="button"
        class="sign"
        title={t('dialog.close')}
        aria-label={t('dialog.close')}
        onclick={onClose}
      >
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none">
          <path d="M3 3l8 8M11 3l-8 8" stroke="currentColor" stroke-width="1.6" />
        </svg>
      </button>
    </header>

    <div class="content">{@render children()}</div>

    {#if hints || actions}
      <footer>
        <div class="hints">{@render hints?.()}</div>
        {@render actions?.()}
      </footer>
    {/if}

    {#if !whole}
      <!-- Last, so that the keyboard starts in the dialog and not on its edge. The line
           changes what stays free of the window; the dialog takes the rest. -->
      <div class="edge">
        <Splitter
          width={windowWidth - shown}
          min={DIALOG_FREE}
          max={Math.max(DIALOG_FREE, windowWidth - DIALOG_MIN)}
          label={t('dialog.resize')}
          bare
          onResize={(free) => width.resize(windowWidth - free)}
          onReset={() => width.reset()}
        />
      </div>
    {/if}
  </div>
</div>

<style>
  .beside {
    position: fixed;
    inset: 0;
    z-index: 50;
    display: flex;
    justify-content: flex-end;
    /* Not `hidden`: a dialog that gets the keyboard while it is still outside the window would
       scroll this into view and jump to the left before it slides in. */
    overflow: clip;
  }

  .veil {
    position: absolute;
    inset: 0;
    background: linear-gradient(
      90deg,
      transparent,
      color-mix(in srgb, var(--color-surface-ink) var(--tint-strong), transparent) 70%
    );
  }

  .dialog {
    position: relative;
    flex: none;
    display: flex;
    flex-direction: column;
    height: 100%;
    padding-left: var(--space-4);
    background: var(--color-surface-panel);
    outline: none;
    box-shadow: -30px 0 80px
      color-mix(in srgb, var(--color-surface-ink) var(--tint-strong), transparent);
  }

  header {
    flex: none;
    display: flex;
    gap: var(--space-8);
    align-items: center;
    height: 56px;
    padding: 0 var(--space-12) 0 var(--space-20);
    border-bottom: 1px solid var(--color-surface-line);
    user-select: none;
  }

  h2 {
    flex: 0 1 auto;
    min-width: 0;
    margin: 0 var(--space-10) 0 0;
    overflow: hidden;
    font-size: var(--font-size-lg);
    font-weight: var(--font-weight-bold);
    color: var(--color-text-strong);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .head {
    flex: 1 0 auto;
    display: flex;
    gap: var(--space-8);
    align-items: center;
  }

  .sign {
    flex: none;
    display: grid;
    place-items: center;
    width: 30px;
    height: 30px;
    padding: 0;
    color: var(--color-text-muted);
    background: none;
    border: 1px solid transparent;
    border-radius: var(--radius-lg);
    cursor: pointer;
  }

  .sign:hover {
    color: var(--color-text-strong);
    border-color: var(--color-surface-line-strong);
  }

  .content {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-height: 0;
  }

  footer {
    flex: none;
    display: flex;
    gap: var(--space-10);
    align-items: center;
    min-height: 40px;
    padding: var(--space-6) var(--space-16) var(--space-6) var(--space-20);
    border-top: 1px solid var(--color-surface-line);
  }

  .hints {
    flex: 1;
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2) var(--space-16);
    font-size: var(--font-size-sm);
    color: var(--color-text-faint);
  }

  .hints :global(kbd) {
    font-family: var(--font-code);
    font-size: var(--font-size-xs);
    color: var(--color-text-muted);
  }

  .edge {
    position: absolute;
    inset: 0 auto 0 -4px;
    z-index: 2;
    display: flex;
  }
</style>
