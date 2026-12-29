<script lang="ts">
  // An `audio` block of an answer: a player where sounds can be played, else its code.
  import CodeBlock from './CodeBlock.svelte';
  import type { Translate } from './i18n';
  import { readSounds } from './soundBlock';
  import SoundPlayer from './SoundPlayer.svelte';
  import { soundsOfAnswers } from './sounds';

  let { code, t }: { code: string; t: Translate } = $props();

  const provided = soundsOfAnswers();
  const named = $derived(readSounds(code));
</script>

{#if provided && named}
  {#key code}
    <SoundPlayer sounds={named} load={provided.load} desk={provided.desk} {t} />
  {/key}
{:else}
  <CodeBlock {code} language="audio" {t} />
{/if}
