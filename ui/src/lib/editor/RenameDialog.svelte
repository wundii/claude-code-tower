<script lang="ts">
  // A name gets another one, everywhere (spec 0045, U1 to U5): every place is shown before
  // anything is written.
  import Button from '../Button.svelte';
  import DialogFrame from '../DialogFrame.svelte';
  import FileIcon from '../FileIcon.svelte';
  import type { Translate } from '../i18n';
  import TextField from '../TextField.svelte';
  import { renameErrorText } from './renameText';
  import type { Named, RenamingState } from './renaming.svelte';

  let {
    renaming,
    named,
    projectPath,
    t,
    onRename,
  }: {
    renaming: RenamingState;
    named: Named;
    projectPath: string | null;
    t: Translate;
    /** Carries out what is shown. */
    onRename: (newName: string) => Promise<void>;
  } = $props();

  // The dialog is there for one name only.
  // svelte-ignore state_referenced_locally
  let name = $state(named.name);
  let field = $state<HTMLInputElement>();

  // Once the dialog stands where it belongs: on its way there the keyboard would get lost.
  $effect(() => {
    field?.focus();
    field?.select();
  });

  const files = $derived(renaming.preview?.files ?? []);
  const places = $derived(files.reduce((sum, file) => sum + file.places.length, 0));
  const ready = $derived(renaming.preview !== null && !renaming.busy);

  function nameOf(path: string): string {
    return path.split('/').pop() ?? path;
  }

  function inProject(path: string): string {
    const root = `${projectPath ?? ''}/`;
    return path.startsWith(root) ? path.slice(root.length) : path;
  }
</script>

<DialogFrame
  name="rename"
  step="l"
  title={t('editor.rename.title', { name: named.name })}
  {t}
  onClose={() => renaming.cancel()}
>
  <form
    onsubmit={(event) => {
      event.preventDefault();
      if (ready) void onRename(name);
    }}
  >
    <TextField
      class="name"
      size="lg"
      code
      aria-label={t('editor.rename.field')}
      bind:value={name}
      oninput={() => renaming.look(name)}
      bind:element={field}
    />
    <p role="status" class:error={renaming.error !== null}>
      {#if renaming.error !== null}
        {renameErrorText(t, renaming.error)}
      {:else if renaming.looking}
        {t('editor.rename.searching')}
      {:else if renaming.preview !== null}
        {t('editor.rename.count', { places: `${places}`, files: `${files.length}` })}
      {/if}
    </p>
  </form>
  <div class="files">
    {#each renaming.preview?.folders ?? [] as folder (folder.path)}
      <section>
        <h3 title={folder.path}>{inProject(folder.path)}/</h3>
        <p class="moved">{t('editor.rename.folder', { name: nameOf(folder.newPath) })}</p>
      </section>
    {/each}
    {#each files as file (file.path)}
      <section>
        <h3 title={file.path}>
          <FileIcon name={nameOf(file.path)} />
          {inProject(file.path)}
        </h3>
        {#if file.newPath}
          <p class="moved">{t('editor.rename.file', { name: nameOf(file.newPath) })}</p>
        {/if}
        <ol>
          {#each file.places as place, index (index)}
            <li>
              <span class="line">{place.line + 1}</span>
              <code>{place.before}<del>{place.old}</del><ins>{place.new}</ins>{place.after}</code>
            </li>
          {/each}
        </ol>
      </section>
    {/each}
  </div>
  {#snippet actions()}
    <Button variant="quiet" size="lg" onclick={() => renaming.cancel()}>
      {t('dialog.cancel')}
    </Button>
    <Button variant="primary" size="lg" disabled={!ready} onclick={() => void onRename(name)}>
      {t('editor.rename.run')}
    </Button>
  {/snippet}
</DialogFrame>

<style>
  form {
    padding: var(--space-16) var(--space-20) 0;
  }

  form :global(.name) {
    width: 100%;
  }

  form p {
    min-height: 20px;
    margin: var(--space-8) 0;
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
  }

  form .error {
    color: var(--color-feedback-error);
  }

  .files {
    padding: 0 var(--space-20) var(--space-16);
  }

  section {
    margin-bottom: var(--space-16);
  }

  h3 {
    display: flex;
    gap: var(--space-8);
    align-items: center;
    margin: 0 0 var(--space-4);
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    font-weight: var(--font-weight-strong);
    color: var(--color-text-strong);
  }

  .moved {
    margin: 0 0 var(--space-4);
    font-size: var(--font-size-sm);
    color: var(--color-brand-highlight);
  }

  ol {
    padding: var(--space-6) 0;
    margin: 0;
    overflow: hidden;
    list-style: none;
    background: var(--color-editor-background);
    border: 1px solid var(--color-editor-line);
    border-radius: var(--radius-md);
  }

  li {
    display: flex;
    gap: var(--space-12);
    padding: var(--space-2) var(--space-12);
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    color: var(--color-editor-text);
  }

  .line {
    flex: none;
    width: 40px;
    color: var(--color-editor-line-number);
    text-align: right;
  }

  code {
    overflow: hidden;
    font: inherit;
    text-overflow: ellipsis;
    white-space: pre;
  }

  del {
    color: var(--color-feedback-error);
  }

  ins {
    margin-left: var(--space-4);
    font-weight: var(--font-weight-strong);
    color: var(--color-signal-done);
    text-decoration: none;
  }
</style>
