<script lang="ts">
  // What holds for every new session (spec 0038, M6): the model the dialog "new session"
  // starts with.
  import type { Translate } from './i18n';
  import { modelName } from './modelName';
  import { START_MODELS, type NewSessionState } from './newSession.svelte';
  import SelectMenu from './SelectMenu.svelte';
  import SettingRow from './SettingRow.svelte';
  import type { SettingId } from './settingsIndex';

  let {
    newSession,
    shows = () => true,
    query = '',
    t,
  }: {
    newSession: NewSessionState;
    shows?: (id: SettingId) => boolean;
    query?: string;
    t: Translate;
  } = $props();
</script>

{#if shows('defaultModel')}
  <SettingRow title={t('settings.default_model')} hint={t('settings.default_model_hint')} {query}>
    <SelectMenu
      label={t('settings.default_model')}
      options={START_MODELS.map((model) => ({ value: model, label: modelName(model) }))}
      value={newSession.defaultModel}
      onPick={(model) => newSession.setDefaultModel(model)}
    />
  </SettingRow>
{/if}
