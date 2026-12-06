// The name of a permission mode in the user's language.

import type { PermissionMode, TextKey } from './bridge';
import type { Translate } from './i18n';

const NAMES: Record<PermissionMode, TextKey> = {
  default: 'console.mode.default',
  acceptEdits: 'console.mode.accept_edits',
  plan: 'console.mode.plan',
  auto: 'console.mode.auto',
  dontAsk: 'console.mode.dont_ask',
  bypassPermissions: 'console.mode.bypass_permissions',
};

export function modeName(mode: PermissionMode, t: Translate): string {
  return t(NAMES[mode]);
}
