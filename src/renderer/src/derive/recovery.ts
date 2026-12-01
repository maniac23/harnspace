import type { RecoveryAction, RecoverySummary } from '../../../shared/journal'

/**
 * The launch recovery's one sentence per action (`docs/product/dashboard-ux.md`).
 * The copy names what happened and what the person can do about it; it never
 * names a path or a journal step they cannot act on.
 */
export const RECOVERY_NOTICE_COPY: Readonly<Record<RecoveryAction, string>> = {
  failed: 'An interrupted write was found. Agent Hub restored the previous state from its backup.',
  committed: 'An interrupted write was found. Agent Hub finished it; the files were already verified.',
  unresolved: 'An interrupted write could not be rolled back. Its backup is kept; open Backups to restore it.',
}

/** Unresolved first: it is the only action that leaves something to do. */
const NOTICE_ORDER: readonly RecoveryAction[] = ['unresolved', 'failed', 'committed']

export interface RecoveryNotice {
  readonly action: RecoveryAction
  readonly message: string
}

/**
 * One notice per distinct action, so several interrupted writes of the same
 * kind still read as one calm launch notice. Dismissal is applied here, which
 * is what keeps a state refresh from resurrecting a notice the person closed.
 * No recoveries means no notices.
 */
export const deriveRecoveryNotices = (
  recoveries: readonly RecoverySummary[],
  dismissed: readonly RecoveryAction[] = [],
): readonly RecoveryNotice[] => {
  const actions = new Set(recoveries.map((recovery) => recovery.action))
  return NOTICE_ORDER.filter((action) => actions.has(action) && !dismissed.includes(action)).map((action) => ({
    action,
    message: RECOVERY_NOTICE_COPY[action],
  }))
}
