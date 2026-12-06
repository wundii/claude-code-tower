// The wording for why the usage of an account could not be asked for.

import type { UsageError } from './bridge';
import type { Translate } from './i18n';

export function usageErrorText(t: Translate, account: string, error: UsageError): string {
  switch (error.kind) {
    case 'unknownAccount':
      return t('usage.error.unknown_account', { account });
    case 'notAsked':
      return t('usage.error.not_asked', { account, reason: error.reason });
    case 'notUnderstood':
      return t('usage.error.not_understood', { account });
  }
}
