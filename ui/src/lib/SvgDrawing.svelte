<script lang="ts">
  // A drawing Claude wrote as an `svg` block (spec 0048), in the same frame as a diagram.
  import DiagramFrame from './DiagramFrame.svelte';
  import { readDrawing } from './drawing';
  import type { Translate } from './i18n';

  let { code, t }: { code: string; t: Translate } = $props();

  const read = $derived(readDrawing(code));
  const drawing = $derived('picture' in read ? read : null);
  const problem = $derived.by(() => {
    if ('picture' in read) return null;
    return 'key' in read ? t(read.key) : read.text;
  });
</script>

<DiagramFrame
  kind="drawing"
  title={drawing?.title ?? t('drawing.title')}
  {code}
  diagram={drawing}
  {problem}
  {t}
/>
