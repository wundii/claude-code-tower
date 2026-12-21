<script lang="ts">
  // An image of a message, large: in the dialog all dialogs share, with the view of the file
  // viewer (zoom, move) and the other images of the message as a strip below.
  import type { FileView, Locale } from './bridge';
  import DialogFrame from './DialogFrame.svelte';
  import type { Translate } from './i18n';
  import ImageView from './ImageView.svelte';
  import type { LookedImage } from './messageImages.svelte';

  let {
    images,
    start,
    locale,
    t,
    onClose,
  }: {
    images: LookedImage[];
    /** The place of the image that is shown first. */
    start: number;
    locale: Locale;
    t: Translate;
    onClose: () => void;
  } = $props();

  // The dialog opens at the image that was clicked and then goes its own way.
  // svelte-ignore state_referenced_locally
  let at = $state(start);
  let data = $state<string | null>(null);

  const shown = $derived(images[at]);

  $effect(() => {
    const image = shown;
    data = null;
    void image?.load().then((url) => {
      if (shown === image) data = url;
    });
  });

  type Picture = Extract<FileView, { kind: 'image' }>;

  /** The image as the viewer takes a picture: its name stands where the path would. */
  const picture = $derived.by((): Picture | null => {
    if (shown === undefined || data === null) return null;

    const [head = '', body = ''] = data.split(',');
    const format = /^data:image\/([a-z0-9]+)/i.exec(head)?.[1] ?? '';
    return {
      kind: 'image',
      path: shown.name,
      data,
      format: format.replace('jpeg', 'jpg').toUpperCase(),
      bytes: Math.floor((body.length * 3) / 4),
      siblings: images.map((image) => image.name),
    };
  });

  const byName = (name: string) => images.findIndex((image) => image.name === name);
</script>

<DialogFrame name="message-image" step="l" title={shown?.name ?? ''} {t} {onClose}>
  <div class="picture">
    {#if picture}
      <ImageView
        {picture}
        {locale}
        {t}
        onShow={(name) => (at = Math.max(byName(name), 0))}
        loadThumb={(name) => images[byName(name)]?.load() ?? Promise.resolve(null)}
      />
    {/if}
  </div>
</DialogFrame>

<style>
  .picture {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
  }
</style>
