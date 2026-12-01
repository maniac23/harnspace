import { describe, expect, it } from 'vitest'

import { toRecoverySummary } from '../../src/main/state/recoveries'
import type { RecoveryAction } from '../../src/shared/journal'
import type { RecoveryResult } from '../../src/main/write/recovery'

const recovered = (action: RecoveryAction, overrides: Partial<RecoveryResult> = {}): RecoveryResult => ({
  journalId: `jrn_${action}`,
  operation: 'install',
  from: 'staged',
  to: 'failed',
  action,
  ...overrides,
})

describe('the recovery summary main exposes', () => {
  it('carries the journal identity, operation, action and both states', () => {
    expect(toRecoverySummary(recovered('failed'))).toEqual({
      journalId: 'jrn_failed',
      operation: 'install',
      action: 'failed',
      from: 'staged',
      to: 'failed',
    })
  })

  it('does not name a backup for a rollback that finished or a write that committed', () => {
    const failed = toRecoverySummary(recovered('failed', { backupId: 'bkp_done' }))
    const committed = toRecoverySummary(
      recovered('committed', { from: 'verified', to: 'committed', backupId: 'bkp_done' }),
    )

    expect(failed).not.toHaveProperty('backupId')
    expect(committed).not.toHaveProperty('backupId')
  })

  it('names the kept backup of an unresolved recovery so the row can reveal it', () => {
    expect(
      toRecoverySummary(recovered('unresolved', { from: 'swapped', to: 'unresolved', backupId: 'bkp_kept' })),
    ).toEqual({
      journalId: 'jrn_unresolved',
      operation: 'install',
      action: 'unresolved',
      from: 'swapped',
      to: 'unresolved',
      backupId: 'bkp_kept',
    })
  })

  it('leaves the backup absent when an unresolved journal recorded none', () => {
    expect(toRecoverySummary(recovered('unresolved', { to: 'unresolved' }))).not.toHaveProperty('backupId')
  })
})
