import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { deriveRecoveryNotices, RECOVERY_NOTICE_COPY } from '../../src/renderer/src/derive/recovery'
import { openIndexDatabase } from '../../src/main/db/database'
import { advanceJournal, insertJournal, readJournal } from '../../src/main/write/journal'
import type { RecoveryAction } from '../../src/shared/journal'
import type { WriteOperation } from '../../src/shared/write-operations'
import { createCompositionFixture, TRUSTED_SENDER, type CompositionFixture } from '../support/composition'
import { createFixtureHome, type FixtureHome } from '../support/fixture-home'

/**
 * `write-path.md`'s recovery surfaces at the launch seam: the reconciliation
 * that happened before the first scan reaches `AppState.recoveries`, it is not
 * repeated on the next launch, and an unresolved rollback names its backup.
 */

const TARGET = '.config/opencode/skills/deploy'
const JOURNAL_ID = 'jrn_interrupted'

const fixtures: FixtureHome[] = []
const compositions: CompositionFixture[] = []

const seeded = (action: RecoveryAction, operation: WriteOperation = 'install'): CompositionFixture => {
  const home = createFixtureHome()
  home.write('.config/opencode/opencode.json', '{}')
  fixtures.push(home)

  const composition = createCompositionFixture('harnspace-recovery-surface-', {
    home,
    setupCompleted: false,
  })
  compositions.push(composition)

  const opened = openIndexDatabase({ file: composition.file, migrationsFolder: join(process.cwd(), 'drizzle') })
  if (opened.kind !== 'ready') throw new Error(`database did not open: ${opened.kind}`)

  insertJournal(opened.db, {
    id: JOURNAL_ID,
    operation,
    agentId: 'opencode',
    sourceId: 'skills-native',
    resourceName: 'deploy',
    targetPath: home.home.resolve(TARGET),
    createdAt: '2026-11-22T12:00:00.000Z',
  })

  if (action === 'committed') advanceJournal(opened.db, JOURNAL_ID, 'verified')
  if (action === 'unresolved') advanceJournal(opened.db, JOURNAL_ID, 'swapped', { backupId: 'bkp_kept' })

  opened.db.close()
  return composition
}

afterEach(() => {
  for (const composition of compositions.splice(0)) composition.dispose()
  for (const fixture of fixtures.splice(0)) fixture.dispose()
})

describe('the launch recovery surface', () => {
  it('reports a rolled-back write, then nothing on the next launch', async () => {
    const composition = seeded('failed')
    const first = composition.open()

    const boot = await first.invoke('app:state', undefined, TRUSTED_SENDER)
    if (!boot.ok) throw new Error(`app state refused: ${boot.error.code}`)
    expect(boot.data.recoveries).toEqual([
      { journalId: JOURNAL_ID, operation: 'install', action: 'failed', from: 'planned', to: 'failed' },
    ])
    expect(deriveRecoveryNotices(boot.data.recoveries)).toEqual([
      { action: 'failed', message: RECOVERY_NOTICE_COPY.failed },
    ])

    first.db.close()
    const second = composition.open()
    const relaunched = await second.invoke('app:state', undefined, TRUSTED_SENDER)
    if (!relaunched.ok) throw new Error(`app state refused: ${relaunched.error.code}`)
    expect(relaunched.data.recoveries).toEqual([])
  })

  it('reports a rolled-forward write after its files were verified', async () => {
    const composition = seeded('committed')
    const opened = composition.open()

    const boot = await opened.invoke('app:state', undefined, TRUSTED_SENDER)
    if (!boot.ok) throw new Error(`app state refused: ${boot.error.code}`)
    expect(boot.data.recoveries).toEqual([
      { journalId: JOURNAL_ID, operation: 'install', action: 'committed', from: 'verified', to: 'committed' },
    ])
    expect(deriveRecoveryNotices(boot.data.recoveries)).toEqual([
      { action: 'committed', message: RECOVERY_NOTICE_COPY.committed },
    ])
  })

  it('reports a failed rollback with its kept backup and does not retry it', async () => {
    const composition = seeded('unresolved')
    const first = composition.open()

    const boot = await first.invoke('app:state', undefined, TRUSTED_SENDER)
    if (!boot.ok) throw new Error(`app state refused: ${boot.error.code}`)
    expect(boot.data.recoveries).toEqual([
      {
        journalId: JOURNAL_ID,
        operation: 'install',
        action: 'unresolved',
        from: 'swapped',
        to: 'unresolved',
        backupId: 'bkp_kept',
      },
    ])
    expect(deriveRecoveryNotices(boot.data.recoveries)).toEqual([
      { action: 'unresolved', message: RECOVERY_NOTICE_COPY.unresolved },
    ])
    expect(readJournal(first.db, JOURNAL_ID)?.state).toBe('unresolved')

    first.db.close()
    const second = composition.open()
    const relaunched = await second.invoke('app:state', undefined, TRUSTED_SENDER)
    if (!relaunched.ok) throw new Error(`app state refused: ${relaunched.error.code}`)
    expect(relaunched.data.recoveries).toEqual([])
    expect(readJournal(second.db, JOURNAL_ID)?.state).toBe('unresolved')
  })

  it.each(['install', 'remove', 'restore'] as const)(
    'shows the rolled-back copy for an interrupted %s',
    async (operation) => {
      const composition = seeded('failed', operation)
      const opened = composition.open()

      const boot = await opened.invoke('app:state', undefined, TRUSTED_SENDER)
      if (!boot.ok) throw new Error(`app state refused: ${boot.error.code}`)
      expect(boot.data.recoveries).toEqual([
        { journalId: JOURNAL_ID, operation, action: 'failed', from: 'planned', to: 'failed' },
      ])
      expect(deriveRecoveryNotices(boot.data.recoveries)).toEqual([
        { action: 'failed', message: RECOVERY_NOTICE_COPY.failed },
      ])
    },
  )

  it('says nothing on a clean launch', async () => {
    const clean = createCompositionFixture('harnspace-recovery-surface-', { setupCompleted: false })
    compositions.push(clean)

    const opened = clean.open()
    const boot = await opened.invoke('app:state', undefined, TRUSTED_SENDER)
    if (!boot.ok) throw new Error(`app state refused: ${boot.error.code}`)
    expect(boot.data.recoveries).toEqual([])
  })
})
