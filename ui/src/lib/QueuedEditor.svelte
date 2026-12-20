<script lang="ts">
  // A message that waits, while the user edits it (spec 0003, W8 to W13): a field like the one
  // to write in at the bottom, with its images, its large pasted texts, the commands, the
  // templates and the earlier inputs.
  import { tick } from 'svelte';
  import type { Locale, SlashCommand, Template } from './bridge';
  import { insertedAt, pasteLabel, withTemplate, type ComposerState } from './composer.svelte';
  import ComposerAttachments from './ComposerAttachments.svelte';
  import type { Translate } from './i18n';
  import type { HistoryEntry } from './inputHistory';
  import InputHistoryPopup from './InputHistoryPopup.svelte';
  import SlashCommandPopup from './SlashCommandPopup.svelte';
  import { SlashOffer } from './slashOffer.svelte';
  import TemplatesPopup from './TemplatesPopup.svelte';
  import { UndoHistory } from './undoHistory';

  let {
    composer,
    id,
    text = $bindable(),
    commands,
    onCommands,
    history,
    locale,
    t,
    onSave,
    onLeave,
    onFocus,
  }: {
    composer: ComposerState;
    /** Under which the composer keeps the images and pasted texts of this message. */
    id: string;
    text: string;
    /** The commands of the session. */
    commands: SlashCommand[];
    /** A command begins: the commands should be read anew. */
    onCommands: () => void;
    /** The earlier inputs, the newest first. */
    history: HistoryEntry[];
    locale: Locale;
    t: Translate;
    onSave: () => void;
    onLeave: () => void;
    /** The user writes here now, and not in the field at the bottom. */
    onFocus: () => void;
  } = $props();

  let field = $state<HTMLTextAreaElement>();
  let historySearch = $state<InputHistoryPopup>();
  let composing = false;
  let editor = $state<HTMLDivElement>();
  let height = $state(0);

  // Its buttons stay in sight when it opens and when it grows with what is put in.
  $effect(() => {
    void height;
    if (editor?.contains(document.activeElement)) editor.scrollIntoView?.({ block: 'nearest' });
  });

  const empty = $derived(text.trim() === '' && composer.images(id).length === 0);

  const offer = new SlashOffer(
    () => text,
    (written) => {
      text = written;
      field?.focus();
    },
    () => commands,
  );
  const naming = $derived(offer.typed !== null);
  $effect(() => {
    if (naming) onCommands();
  });

  // Tower puts texts into the field, too, so it keeps what Ctrl+Z takes back on its own.
  const undoHistory = new UndoHistory();
  const MESSAGE = 'message';

  function note() {
    if (!composing) undoHistory.note(MESSAGE, text);
  }
  $effect(() => {
    void text;
    note();
  });

  function step(direction: 'undo' | 'redo') {
    note();
    const taken = undoHistory[direction](MESSAGE);
    if (taken === null) return;

    text = taken.text;
    offer.textChanged();
    void tick().then(() => field?.setSelectionRange(taken.caret, taken.caret));
  }

  /** Puts a text where the caret stands, e.g. the mentions of dropped files. */
  export function insert(added: string) {
    const start = field?.selectionStart ?? text.length;
    const end = field?.selectionEnd ?? text.length;
    const written = insertedAt(text, start, end, added);
    const caret = written.length - (text.length - end);

    text = written;
    void tick().then(() => {
      field?.focus();
      field?.setSelectionRange(caret, caret);
    });
  }

  function onPaste(event: ClipboardEvent) {
    const pasted = composer.paste(id, event.clipboardData, pasteLabel(t, locale));
    if (pasted.handled) event.preventDefault();
    if (pasted.insert !== null) insert(pasted.insert);
  }

  function onBeforeInput(event: InputEvent) {
    if (event.inputType !== 'historyUndo' && event.inputType !== 'historyRedo') return;

    event.preventDefault();
    step(event.inputType === 'historyUndo' ? 'undo' : 'redo');
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.isComposing) return;
    if (offer.onKey(event)) {
      event.stopPropagation();
      return;
    }

    if (event.key === 'Escape') {
      event.stopPropagation();
      onLeave();
      return;
    }
    // As in the field at the bottom: Enter is done, Shift+Enter makes a new line.
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      if (!empty) onSave();
      return;
    }

    if (!event.ctrlKey || event.altKey || event.metaKey) return;
    const key = event.key.toLowerCase();
    const redo = (key === 'z' && event.shiftKey) || (key === 'y' && !event.shiftKey);
    if (key === 'z' || redo) {
      event.preventDefault();
      step(redo ? 'redo' : 'undo');
    } else if (key === 'r' && !event.shiftKey) {
      event.preventDefault();
      historySearch?.show();
    }
  }

  function takeTemplate(template: Template) {
    text = withTemplate(text, template);
    field?.focus();
  }

  function takeFromHistory(earlier: string) {
    text = earlier;
    field?.focus();
  }

  function startWriting(node: HTMLTextAreaElement) {
    node.focus();
    node.setSelectionRange(node.value.length, node.value.length);
  }
</script>

<div class="editor" bind:this={editor} bind:clientHeight={height}>
  <div class="title">
    <svg aria-hidden="true" width="13" height="13" viewBox="0 0 14 14" fill="none">
      <path d="M2 12l.6-2.8L9.4 2.4l2.2 2.2-6.8 6.8z" stroke="currentColor" stroke-width="1.3" />
    </svg>
    <strong>{t('console.edit_queued_field')}</strong>
    <span>{t('console.edit_queued_hint')}</span>
  </div>
  <ComposerAttachments
    {composer}
    sessionId={id}
    draft={text}
    {t}
    {locale}
    onDraft={(written) => (text = written)}
  />
  <!-- The text behind the field makes it as large as what is written in it. -->
  <div class="writing">
    <div class="sized" data-text={text}>
      <textarea
        rows="1"
        aria-label={t('console.edit_queued_field')}
        bind:this={field}
        bind:value={text}
        oninput={() => offer.textChanged()}
        onbeforeinput={onBeforeInput}
        oncompositionstart={() => (composing = true)}
        oncompositionend={() => {
          composing = false;
          note();
        }}
        onpaste={onPaste}
        onkeydown={onKeydown}
        onfocus={onFocus}
        {@attach startWriting}></textarea>
    </div>
  </div>
  <div class="toolbar">
    <TemplatesPopup
      {composer}
      draft={text}
      {t}
      onPick={takeTemplate}
      onClose={() => field?.focus()}
    />
    <InputHistoryPopup
      bind:this={historySearch}
      {history}
      {t}
      {locale}
      onPick={takeFromHistory}
      onClose={() => field?.focus()}
    />
    <button type="button" class="leave" onclick={onLeave}>{t('dialog.cancel')}</button>
    <button type="button" class="save" disabled={empty} onclick={onSave}>
      {t('console.save_queued')}
    </button>
  </div>
  {#if offer.shown.length > 0}
    <SlashCommandPopup
      commands={offer.shown}
      active={offer.marked}
      {t}
      onPick={(command) => offer.pick(command)}
    />
  {/if}
</div>

<style>
  /* The popups lie above it. */
  .editor {
    position: relative;
    width: 100%;
    max-width: var(--conversation-width);
    background: var(--color-surface-panel);
    border: 1px solid var(--color-brand-secondary);
    border-radius: var(--radius-lg);
    box-shadow: var(--glow-lg)
      color-mix(in srgb, var(--color-brand-secondary) var(--tint-selected), transparent);
    /* Room for its glow at the edge it is scrolled to. */
    scroll-margin: 20px;
    animation: opened var(--motion-fast) var(--ease);
  }

  @keyframes opened {
    from {
      opacity: 0;
      transform: translateY(4px);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .editor {
      animation: none;
    }
  }

  .title {
    display: flex;
    gap: var(--space-8);
    align-items: center;
    padding: var(--space-8) var(--space-16);
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
    background: color-mix(in srgb, var(--color-brand-secondary) var(--tint-soft), transparent);
    border-bottom: 1px solid var(--color-surface-line);
    border-radius: var(--radius-lg) var(--radius-lg) 0 0;
  }

  .title strong {
    font-weight: var(--font-weight-strong);
    color: var(--color-text-strong);
  }

  .title svg {
    flex: none;
    color: var(--color-brand-secondary-end);
  }

  .writing {
    max-height: 40vh;
    padding: var(--space-12) var(--space-16);
    overflow-y: auto;
  }

  .sized {
    display: grid;
    min-height: 42px;
  }

  .sized::after {
    visibility: hidden;
    content: attr(data-text) ' ';
  }

  .sized::after,
  textarea {
    grid-area: 1 / 1;
    min-width: 0;
    padding: 0;
    font: inherit;
    font-size: var(--font-size-lg);
    line-height: 1.5;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }

  textarea {
    overflow: hidden;
    color: var(--color-text-strong);
    resize: none;
    background: none;
    border: 0;
    outline: none;
  }

  .toolbar {
    display: flex;
    gap: var(--space-8);
    align-items: center;
    justify-content: flex-end;
    min-height: 44px;
    padding: var(--space-6) var(--space-8);
    border-top: 1px solid var(--color-surface-line);
  }

  .leave,
  .save {
    height: 30px;
    padding: 0 var(--space-16);
    font: inherit;
    font-size: var(--font-size-sm);
    border-radius: var(--radius-md);
    cursor: pointer;
  }

  .leave {
    margin-left: var(--space-4);
    color: var(--color-text-normal);
    background: none;
    border: 1px solid var(--color-surface-line-strong);
  }

  .leave:hover,
  .leave:focus-visible {
    color: var(--color-text-strong);
    border-color: var(--color-brand-secondary);
  }

  .save {
    font-weight: var(--font-weight-bold);
    color: var(--color-surface-ink);
    background: linear-gradient(
      90deg,
      var(--color-brand-secondary),
      var(--color-brand-secondary-end)
    );
    border: 0;
  }

  .save:disabled {
    cursor: not-allowed;
    opacity: var(--opacity-disabled);
  }
</style>
