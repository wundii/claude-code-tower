// Why something was not renamed, in the words of the user.

import type { RenameError } from '../bridge';
import type { Translate } from '../i18n';

function nameOf(path: string): string {
  return path.split('/').pop() ?? path;
}

export function renameErrorText(t: Translate, error: RenameError): string {
  switch (error.kind) {
    case 'notPossible':
      return error.reason ?? t('editor.rename.failed');
    case 'noAnswer':
      return t('editor.rename.no_answer');
    case 'foreign':
      return t('editor.rename.foreign', { path: error.path });
    case 'outdated':
      return t('editor.rename.outdated', { name: nameOf(error.path) });
    case 'unsaved':
      return t('editor.rename.unsaved', { name: nameOf(error.path) });
    case 'claudeWrites':
      return t('editor.rename.claude', { name: nameOf(error.path) });
    case 'notWritten':
      return error.left.length === 0
        ? t('editor.rename.not_written', { reason: error.reason })
        : t('editor.rename.left', { files: error.left.map(nameOf).join(', ') });
  }
}
