import type { RecoverySummary } from '../../shared/journal'
import type { RecoveryResult } from '../write/recovery'

/**
 * The launch reconciliation's main-internal result, narrowed to the facts the
 * renderer may show (`docs/architecture/ipc.md`). A backup id crosses only for
 * an unresolved recovery, where it is the thing the person has to act on; a
 * committed or rolled-back write has nothing left to restore.
 */
const backupIdOf = (recovered: RecoveryResult): Pick<RecoverySummary, 'backupId'> => {
  switch (recovered.action) {
    case 'failed':
    case 'committed':
      return {}
    case 'unresolved':
      return recovered.backupId === undefined ? {} : { backupId: recovered.backupId }
  }
}

export const toRecoverySummary = (recovered: RecoveryResult): RecoverySummary => ({
  journalId: recovered.journalId,
  operation: recovered.operation,
  action: recovered.action,
  from: recovered.from,
  to: recovered.to,
  ...backupIdOf(recovered),
})

export const toRecoverySummaries = (recovered: readonly RecoveryResult[]): RecoverySummary[] =>
  recovered.map(toRecoverySummary)
