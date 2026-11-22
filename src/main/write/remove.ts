import { renameSync } from 'node:fs'
import { dirname, join } from 'node:path'

import { treeHash } from '../scan/tree-hash'
import { captureBackup, restoreBackup } from './backup'
import { removeTree } from './copy-tree'
import { failureOf, type WriteFailureKey } from './failures'
import { createWriteId } from './ids'
import { advanceJournal, insertJournal, type WriteOutcome } from './journal'
import type { ExecuteWriteOptions } from './install'
import { beginWrite, endWrite } from './mutex'
import { STAGE_PREFIX, pathExists, storedPath } from './paths'
import { BlockedPlanError } from './plan'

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
): WriteOutcome => {
  advanceJournal(options.db, journalId, 'failed', {
    now: (options.now ?? (() => new Date()))().toISOString(),
    failure: failureOf(key, message),
  })
  return { journalId, state: 'failed' }
}

const deleteManagedRecord = (options: ExecuteWriteOptions, targetPath: string): void => {
  options.db
    .prepare('DELETE FROM managed_installation WHERE agent_id = ? AND path = ?')
    .run(options.plan.agentId, storedPath(options.home, targetPath))
}

export const executeRemove = (options: ExecuteWriteOptions): WriteOutcome => {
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
      createdAt: stamp(),
    })
    options.abort.freezeAt('planned', journalId)

    const backup = captureBackup({ backupsRoot: options.backupsRoot, home, plan, now })
    advanceJournal(db, journalId, 'backed-up', { now: stamp(), backupId: backup.id })
    options.abort.freezeAt('backed-up', journalId)

    // A target that changed since the preview forces a fresh preview; the
    // backup has already captured whatever is there, so aborting loses nothing.
    if (treeHash(plan.targetPath) !== expectedHash) {
      return failWrite(options, journalId, 'sourceChanged', 'the target changed between plan and commit')
    }

    if (!pathExists(plan.targetPath)) {
      return failWrite(options, journalId, 'targetVanished', 'the target vanished between plan and commit')
    }

    renameSync(plan.targetPath, stagePath)
    advanceJournal(db, journalId, 'swapped', { now: stamp() })
    options.abort.freezeAt('swapped', journalId)

    if (pathExists(plan.targetPath)) {
      return rollback(options, journalId, backup.id, stagePath, 'targetAppeared')
    }

    db.transaction(() => {
      deleteManagedRecord(options, plan.targetPath)
      advanceJournal(db, journalId, 'verified', { now: stamp() })
    }).immediate()
    options.abort.freezeAt('verified', journalId)

    // The old tree is deleted before the terminal state, so `committed` means
    // the stage is gone too; a crash in between rolls forward from `verified`.
    removeTree(stagePath)
    advanceJournal(db, journalId, 'committed', { now: stamp() })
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
): WriteOutcome => {
  try {
    restoreBackup({ backupsRoot: options.backupsRoot, id: backupId, targetPath: options.plan.targetPath })
    removeTree(stagePath)
    return failWrite(options, journalId, key, 'the remove did not verify and was rolled back')
  } catch (error) {
    advanceJournal(options.db, journalId, 'unresolved', {
      now: (options.now ?? (() => new Date()))().toISOString(),
      failure: failureOf('rollbackFailed', error instanceof Error ? error.message : String(error)),
    })
    return { journalId, state: 'unresolved' }
  }
}
