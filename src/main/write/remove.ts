import { renameSync } from 'node:fs'
import { dirname, join } from 'node:path'

import { treeHash } from '../scan/tree-hash'
import { captureBackup, rollbackFromBackup } from './backup'
import { removeTree } from './copy-tree'
import { failureOf, type WriteFailureKey } from './failures'
import { createWriteId } from './ids'
import { advanceJournal, insertJournal, type JournalOutcome } from './journal'
import type { ExecuteWriteOptions } from './install'
import { beginWrite, endWrite } from './mutex'
import { STAGE_PREFIX, availableBytesAt, pathExists, storedPath } from './paths'
import { BlockedPlanError } from './plan'
import { readManagedRecordAtPath } from './records'

/**
 * The remove sequence from `write-path.md`: the target is renamed aside, never
 * deleted in place, so its disappearance is atomic. The old tree waits in the
 * stage until the absence is verified and committed; recovery restores it from
 * the backup if the process dies before `verified`.
 */

const failWrite = (
  options: ExecuteWriteOptions,
  journalId: string,
  key: WriteFailureKey,
  message: string,
): JournalOutcome => {
  advanceJournal(options.db, journalId, 'failed', {
    now: (options.now ?? (() => new Date()))().toISOString(),
    failure: failureOf(key, message),
  })
  options.onState?.('failed')
  return { journalId, state: 'failed' }
}

const deleteManagedRecords = (options: ExecuteWriteOptions, targetPath: string): void => {
  // The path is gone for every agent that read it, so every record naming it is
  // stale — not only the record of the pair whose row started the remove.
  options.db.prepare('DELETE FROM managed_installation WHERE path = ?').run(storedPath(options.home, targetPath))
}

export const executeRemove = (options: ExecuteWriteOptions): JournalOutcome => {
  const { db, home, plan } = options
  if (plan.kind !== 'remove') throw new Error(`executeRemove was given a ${plan.kind} plan`)
  if (plan.conflicts.length > 0) throw new BlockedPlanError(plan.conflicts.map((conflict) => conflict.code))
  if (plan.expectedTargetHash === undefined) throw new Error('a remove plan must name the target hash')

  const expectedHash = plan.expectedTargetHash
  const now = options.now ?? (() => new Date())
  const stamp = (): string => now().toISOString()

  beginWrite(plan.resourceName)
  const journalId = createWriteId('jrn', now().getTime())
  const stagePath = join(dirname(plan.targetPath), `${STAGE_PREFIX}${journalId}`)

  try {
    insertJournal(db, {
      id: journalId,
      operation: 'remove',
      agentId: plan.agentId,
      sourceId: plan.sourceId,
      resourceName: plan.resourceName,
      targetPath: storedPath(home, plan.targetPath),
      stagePath: storedPath(home, stagePath),
      expectedTargetHash: expectedHash,
      readers: plan.otherReaders,
      createdAt: stamp(),
    })
    options.onState?.('planned')
    options.onStep?.(journalId, 'plan')
    options.abort.freezeAt('planned', journalId)

    // A remove copies the whole target into its backup, so it consumes space
    // exactly as an install does before it. Insufficient space aborts here.
    const available = options.availableBytes?.() ?? availableBytesAt(dirname(plan.targetPath))
    if (available !== null && available < plan.totalBytes) {
      return failWrite(options, journalId, 'insufficientSpace', `the target volume has ${available} bytes free`)
    }

    options.onStep?.(journalId, 'backup')
    const backup = captureBackup({
      backupsRoot: options.backupsRoot,
      home,
      plan,
      now,
      // A shared path's record may live under another agent's pair; the backup
      // must still carry the identity so a restore returns it to Managed.
      previousRecord: readManagedRecordAtPath(db, home, plan.agentId, plan.targetPath),
    })
    advanceJournal(db, journalId, 'backed-up', { now: stamp(), backupId: backup.id })
    options.onState?.('backed-up')
    options.abort.freezeAt('backed-up', journalId)

    // A target that changed since the preview forces a fresh preview; the
    // backup has already captured whatever is there, so aborting loses nothing.
    if (treeHash(plan.targetPath) !== expectedHash) {
      return failWrite(options, journalId, 'sourceChanged', 'the target changed between plan and commit')
    }

    if (!pathExists(plan.targetPath)) {
      return failWrite(options, journalId, 'targetVanished', 'the target vanished between plan and commit')
    }

    options.onStep?.(journalId, 'swap')
    renameSync(plan.targetPath, stagePath)
    advanceJournal(db, journalId, 'swapped', { now: stamp() })
    options.onState?.('swapped')
    options.abort.freezeAt('swapped', journalId)

    options.onStep?.(journalId, 'verify')
    if (pathExists(plan.targetPath)) {
      return rollback(options, journalId, backup.id, stagePath, 'targetAppeared')
    }

    db.transaction(() => {
      deleteManagedRecords(options, plan.targetPath)
      advanceJournal(db, journalId, 'verified', { now: stamp() })
    }).immediate()
    options.onState?.('verified')
    options.abort.freezeAt('verified', journalId)

    // The old tree is deleted before the terminal state, so `committed` means
    // the stage is gone too; a crash in between rolls forward from `verified`.
    options.onStep?.(journalId, 'commit')
    removeTree(stagePath)
    advanceJournal(db, journalId, 'committed', { now: stamp() })
    options.onState?.('committed')
    options.abort.freezeAt('committed', journalId)
    return { journalId, state: 'committed' }
  } finally {
    endWrite()
  }
}

const rollback = (
  options: ExecuteWriteOptions,
  journalId: string,
  backupId: string,
  stagePath: string,
  key: WriteFailureKey,
): JournalOutcome => {
  options.onStep?.(journalId, 'rollback')
  try {
    rollbackFromBackup({ backupsRoot: options.backupsRoot, id: backupId, targetPath: options.plan.targetPath })
    removeTree(stagePath)
    return failWrite(options, journalId, key, 'the remove did not verify and was rolled back')
  } catch (error) {
    advanceJournal(options.db, journalId, 'unresolved', {
      now: (options.now ?? (() => new Date()))().toISOString(),
      failure: failureOf('rollbackFailed', error instanceof Error ? error.message : String(error)),
    })
    options.onState?.('unresolved')
    return { journalId, state: 'unresolved' }
  }
}
