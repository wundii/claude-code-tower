<script lang="ts">
  // What the user has to decide when the file changed beside them (spec 0044, K2 to K5): one
  // line under the head of the editor, and below it the places both changed, if they want
  // both. It also offers the way back after the choice.
  import Button from '../Button.svelte';
  import type { MergeSide } from '../bridge';
  import type { Translate } from '../i18n';
  import type { FileEditorState } from './fileEditor.svelte';

  let { editor, t }: { editor: FileEditorState; t: Translate } = $props();

  const conflict = $derived(editor.status.kind === 'conflict' ? editor.status : null);
  const picked = $derived(editor.choices.every((choice) => choice !== null));
  const SIDES: MergeSide[] = ['mine', 'theirs'];
</script>

{#if conflict}
  <div class="bar conflict" role="alert">
    <p>
      <strong>{t(conflict.deleted ? 'editor.conflict.deleted' : 'editor.conflict.title')}</strong>
      {t('editor.conflict.hint')}
    </p>
    <div class="answers">
      <Button size="sm" onclick={() => void editor.decide({ kind: 'mine' })}>
        {t('editor.conflict.mine')}
      </Button>
      <Button size="sm" onclick={() => void editor.decide({ kind: 'theirs' })}>
        {t(conflict.deleted ? 'editor.conflict.delete' : 'editor.conflict.theirs')}
      </Button>
      {#if !conflict.deleted && editor.overlaps === null}
        <Button size="sm" variant="primary" onclick={() => void editor.bringTogether()}>
          {t('editor.conflict.together')}
        </Button>
      {/if}
    </div>
  </div>
  {#if editor.overlaps}
    <section class="places" aria-label={t('editor.conflict.together')}>
      <p>{t('editor.conflict.choose')}</p>
      {#each editor.overlaps as overlap, index (index)}
        <div
          class="place"
          role="group"
          aria-label={t('editor.conflict.spot', {
            number: `${index + 1}`,
            total: `${editor.overlaps.length}`,
          })}
        >
          {#each SIDES as side (side)}
            <div class="side" class:picked={editor.choices[index] === side}>
              <Button
                size="sm"
                pressed={editor.choices[index] === side}
                onclick={() => (editor.choices[index] = side)}
              >
                {t(side === 'mine' ? 'editor.conflict.my_lines' : 'editor.conflict.their_lines')}
              </Button>
              {#if overlap[side] === ''}
                <p>{t('editor.conflict.no_lines')}</p>
              {:else}
                <pre>{overlap[side]}</pre>
              {/if}
            </div>
          {/each}
        </div>
      {/each}
      <div class="answers">
        <Button size="sm" variant="quiet" onclick={() => (editor.overlaps = null)}>
          {t('editor.conflict.back')}
        </Button>
        <Button
          size="sm"
          variant="primary"
          disabled={!picked}
          onclick={() => void editor.applyChoices()}
        >
          {t('editor.conflict.apply')}
        </Button>
      </div>
    </section>
  {/if}
{:else if editor.canTakeBack}
  <div class="bar" role="status">
    <p>{t('editor.decided')}</p>
    <div class="answers">
      <Button size="sm" variant="quiet" onclick={() => void editor.takeBack()}>
        {t('editor.take_back')}
      </Button>
    </div>
  </div>
{/if}

<style>
  .bar {
    display: flex;
    flex: none;
    flex-wrap: wrap;
    gap: var(--space-8);
    align-items: center;
    min-height: 40px;
    padding: var(--space-6) var(--space-12) var(--space-6) var(--space-16);
    font-size: var(--font-size-sm);
    color: var(--color-text-normal);
    background: var(--color-editor-gutter);
    border-bottom: 1px solid var(--color-editor-line);
  }

  .conflict {
    box-shadow: inset 3px 0 var(--color-signal-your-turn);
  }

  p {
    margin: 0;
  }

  strong {
    font-weight: var(--font-weight-strong);
    color: var(--color-text-strong);
  }

  .answers {
    display: flex;
    gap: var(--space-8);
    margin-left: auto;
  }

  .places {
    display: flex;
    flex: 0 1 auto;
    flex-direction: column;
    gap: var(--space-12);
    max-height: 60%;
    padding: var(--space-12) var(--space-16);
    overflow-y: auto;
    font-size: var(--font-size-sm);
    color: var(--color-text-normal);
    background: var(--color-editor-gutter);
    border-bottom: 1px solid var(--color-editor-line);
  }

  .place {
    display: grid;
    flex: none;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-12);
  }

  .side {
    display: flex;
    flex-direction: column;
    gap: var(--space-8);
    align-items: flex-start;
    min-width: 0;
    padding: var(--space-8);
    background: var(--color-editor-background);
    border: 1px solid var(--color-editor-line);
    border-radius: var(--radius-md);
  }

  .side.picked {
    border-color: var(--color-brand-secondary);
  }

  .side p {
    color: var(--color-text-muted);
  }

  pre {
    width: 100%;
    margin: 0;
    overflow-x: auto;
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    line-height: 1.55;
    color: var(--color-editor-text);
    user-select: text;
  }
</style>
