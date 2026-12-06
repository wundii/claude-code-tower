// The wording for what can go wrong with accounts.

import type { AccountError } from './bridge';
import type { Translate } from './i18n';

export function accountErrorText(t: Translate, error: AccountError): string {
  switch (error.kind) {
    case 'blankName':
      return t('accounts.error.blank_name');
    case 'nameTaken':
      return t('accounts.error.name_taken');
    case 'notAFolder':
      return t('accounts.error.not_a_folder', { path: error.path });
    case 'folderTaken':
      return t('accounts.error.folder_taken');
    case 'inUse':
      return t('accounts.error.in_use');
    // The UI offers neither to remove the main account nor one that is not listed.
    case 'main':
    case 'unknown':
    case 'storage':
      return t('accounts.error.storage');
  }
}
