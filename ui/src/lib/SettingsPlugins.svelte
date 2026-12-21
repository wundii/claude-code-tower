<script lang="ts">
  // The plugins of Claude Code in the settings: all of them, with their versions (spec 0020).
  import type { Translate } from './i18n';
  import PluginUpdates from './PluginUpdates.svelte';
  import type { PluginUpdatesState } from './pluginUpdates.svelte';

  let { plugins, t }: { plugins: PluginUpdatesState; t: Translate } = $props();
</script>

<div class="plugins">
  <PluginUpdates {plugins} {t} />
</div>

<style>
  .plugins {
    margin-top: var(--space-12);
  }
</style>
