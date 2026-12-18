// The wording for what can go wrong with GitLab and GitHub (spec 0027, M1).

import type { ApproveFailure, ApproveStep, ForgeError } from './bridge';
import type { Translate } from './i18n';

/** One sentence for the error. `needsToken` is no failure: the UI asks for a token instead. */
export function forgeErrorText(t: Translate, error: ForgeError): string {
  switch (error.kind) {
    case 'offline':
      return t('forges.error.offline', { host: error.host });
    case 'rejected':
      return t('forges.error.rejected', { host: error.host });
    case 'server':
      return t('forges.error.server', { host: error.host, status: String(error.status) });
    case 'unknown':
    case 'needsToken':
      return t('forges.error.unknown', { host: error.host });
    case 'storage':
      return t('forges.error.storage');
  }
}

/** What the server said, for "Details", if there is something. */
export function forgeErrorDetails(error: ForgeError): string | null {
  switch (error.kind) {
    case 'offline':
    case 'server':
      return error.details.trim() === '' ? null : error.details;
    case 'storage':
      return error.reason;
    default:
      return null;
  }
}

const APPROVE_STEPS: Record<ApproveStep, Parameters<Translate>[0]> = {
  draft: 'mr.approve_failed.draft',
  comment: 'mr.approve_failed.comment',
  resolve: 'mr.approve_failed.resolve',
  approve: 'mr.approve_failed.approve',
};

/** Which parts of an approve failed and why (spec 0027, A6), one sentence each. */
export function approveFailuresText(t: Translate, failures: ApproveFailure[]): string {
  return failures
    .map((failure) => t(APPROVE_STEPS[failure.step], { reason: forgeErrorText(t, failure.error) }))
    .join(' ');
}
