<script lang="ts">
  // After `/clear` the session goes on with a new conversation without a name: this asks for
  // one. Enter keeps it, Escape or "Später" leave the name to Claude.
  import Button from './Button.svelte';
  import TextField from './TextField.svelte';
  import type { Translate } from './i18n';
  import QuestionDialog from './QuestionDialog.svelte';

  let {
    t,
    onName,
    onSkip,
  }: {
    t: Translate;
    onName: (name: string) => void;
    onSkip: () => void;
  } = $props();

  let field = $state<HTMLInputElement>();
  let name = $state('');

  $effect(() => field?.focus());

  function keep() {
    const trimmed = name.trim();
    if (trimmed === '') onSkip();
    else onName(trimmed);
  }
</script>

<QuestionDialog topic="/clear" text={t('sessions.cleared.title')} onClose={onSkip}>
  <TextField
    class="name"
    size="lg"
    bare
    bind:element={field}
    bind:value={name}
    aria-label={t('sessions.rename.field')}
    placeholder={t('sessions.new.name.placeholder')}
    onkeydown={(event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        keep();
      }
    }}
  />
  {#snippet answers()}
    <Button variant="quiet" size="lg" onclick={onSkip}>{t('sessions.cleared.skip')}</Button>
    <Button variant="primary" size="lg" onclick={keep}>{t('sessions.cleared.keep')}</Button>
  {/snippet}
</QuestionDialog>
