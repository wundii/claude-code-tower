<script lang="ts">
  // How Tower looks and what it shows.
  import type { Translate } from './i18n';
  import type { KeptSwitch } from './keptSwitch.svelte';
  import Segments from './Segments.svelte';
  import SettingRow from './SettingRow.svelte';
  import type { SettingId } from './settingsIndex';
  import Switch from './Switch.svelte';
  import { TEXT_SIZES, type TextSizeState } from './textSize.svelte';

  let {
    textSize,
    bashChanges,
    gitLogSplit,
    shows = () => true,
    query = '',
    t,
  }: {
    textSize: TextSizeState;
    bashChanges: KeptSwitch;
    gitLogSplit: KeptSwitch;
    /** Which settings the search leaves. */
    shows?: (id: SettingId) => boolean;
    query?: string;
    t: Translate;
  } = $props();

  function chooseDiff(split: boolean) {
    if (split !== gitLogSplit.on) gitLogSplit.toggle();
  }
</script>

{#if shows('textSize')}
  <SettingRow title={t('settings.text_size')} hint={t('settings.text_size_hint')} {query}>
    <Segments
      label={t('settings.text_size')}
      options={TEXT_SIZES.map((size) => ({ value: size, label: t(`app.text_size.${size}`) }))}
      value={textSize.size}
      onPick={(size) => textSize.choose(size)}
    />
  </SettingRow>
{/if}
{#if shows('bashChanges')}
  <SettingRow title={t('console.changes.show')} hint={t('settings.bash_changes_hint')} {query}>
    <Switch
      label={t('console.changes.show')}
      on={bashChanges.on}
      onToggle={() => bashChanges.toggle()}
    />
  </SettingRow>
{/if}
{#if shows('gitDiff')}
  <SettingRow title={t('settings.git_diff')} hint={t('settings.git_diff_hint')} {query}>
    <Segments
      label={t('settings.git_diff')}
      options={[
        { value: 'lines', label: t('git_log.diff.lines') },
        { value: 'split', label: t('git_log.diff.split') },
      ]}
      value={gitLogSplit.on ? 'split' : 'lines'}
      onPick={(way) => chooseDiff(way === 'split')}
    />
  </SettingRow>
{/if}
