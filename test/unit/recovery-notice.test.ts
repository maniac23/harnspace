import { describe, expect, it } from 'vitest'

import type { RecoveryAction, RecoverySummary } from '../../src/shared/journal'
import { RECOVERY_NOTICE_COPY, deriveRecoveryNotices } from '../../src/renderer/src/derive/recovery'

const recovery = (action: RecoveryAction, journalId = `jrn_${action}`): RecoverySummary => ({
  journalId,
  operation: 'install',
  action,
  from: 'staged',
  to: action === 'committed' ? 'committed' : action === 'unresolved' ? 'unresolved' : 'failed',
  ...(action === 'unresolved' ? { backupId: 'bkp_kept' } : {}),
})

describe('the launch recovery notice', () => {
  it('says exactly what happened for each action', () => {
    expect(deriveRecoveryNotices([recovery('failed')])).toEqual([
      {
        action: 'failed',
        message: 'An interrupted write was found. Agent Hub restored the previous state from its backup.',
      },
    ])
    expect(deriveRecoveryNotices([recovery('committed')])).toEqual([
      {
        action: 'committed',
        message: 'An interrupted write was found. Agent Hub finished it; the files were already verified.',
      },
    ])
    expect(deriveRecoveryNotices([recovery('unresolved')])).toEqual([
      {
        action: 'unresolved',
        message: 'An interrupted write could not be rolled back. Its backup is kept; open Backups to restore it.',
      },
    ])
  })

  it('renders nothing when the launch recovered nothing', () => {
    expect(deriveRecoveryNotices([])).toEqual([])
  })

  it('collapses several recoveries of one action into one calm notice', () => {
    const notices = deriveRecoveryNotices([
      recovery('failed', 'jrn_one'),
      recovery('failed', 'jrn_two'),
      recovery('committed'),
    ])

    expect(notices.map((notice) => notice.action)).toEqual(['failed', 'committed'])
    expect(notices[0]?.message).toBe(RECOVERY_NOTICE_COPY.failed)
  })

  it('puts the unresolved notice first and keeps a stable order', () => {
    const notices = deriveRecoveryNotices([recovery('committed'), recovery('failed'), recovery('unresolved')])

    expect(notices.map((notice) => notice.action)).toEqual(['unresolved', 'failed', 'committed'])
  })

  it('does not resurrect a dismissed action on the next derivation', () => {
    const recoveries = [recovery('failed'), recovery('unresolved')]

    expect(deriveRecoveryNotices(recoveries, ['unresolved']).map((notice) => notice.action)).toEqual(['failed'])
    expect(deriveRecoveryNotices(recoveries, ['unresolved', 'failed'])).toEqual([])
  })
})
