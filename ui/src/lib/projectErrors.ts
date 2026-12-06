// The wording for what can go wrong with projects.

import type { ProjectError } from './bridge';
import type { Translate } from './i18n';

export function projectErrorText(t: Translate, error: ProjectError): string {
  switch (error.kind) {
    case 'notAFolder':
      return t('projects.error.not_a_folder', { path: error.path });
    case 'hasSessions':
      return t('projects.error.has_sessions');
    case 'storage':
      return t('projects.error.storage');
  }
}
