import { mkdirSync, renameSync } from 'node:fs'
import { dirname, join } from 'node:path'

import { restoreOutcome } from '../../shared/write'
import { treeHash } from '../scan/tree-hash'
import {
  backupFilesPath,
  captureBackup,
  isBackupWritingTarget,
  rollbackFromBackup,
  verifyBackup,
  type BackupManifest,
} from './backup'
import { copyTree, removeTree } from './copy-tree'
import { failureOf, type WriteFailureKey } from './failures'
import { createWriteId } from './ids'
import { advanceJournal, insertJournal, type JournalOutcome } from './journal'
import type { ExecuteWriteOptions } from './install'
import { beginWrite, endWrite } from './mutex'
import { STAGE_PREFIX, availableBytesAt, pathExists, replacedStagePath, storedPath } from './paths'
import { BlockedPlanError, conflictForBackupProblem } from './plan'
import { MANAGED_KIND, readManagedRecord } from './records'

/**
 * The restore sequence from `write-path.md`: verify the backup at all three
 * levels, plan against the current target, back the current state up, stage the
 * backup beside the target, rename, verify, then rewrite the managed record
 * from the manifest. A corrupt backup never reaches the target.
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

/**
 * The record a manifest carries is the Installation's identity; its tree hash
 * is the restored tree, so the Installation returns to Managed rather than
 * Drifted straight away. A backup with no record restores Detected files.
 */
const rewriteRestoreRecord = (options: ExecuteWriteOptions, manifest: BackupManifest, sourceBackupId: string): void => {
  const { db, home } = options
  const path = storedPath(home, options.plan.targetPath)
  const previous = manifest.previousRecord

  const upsert = (record: NonNullable<typeof previous>): void => {
    db.prepare(
      `INSERT INTO managed_installation
         (agent_id, kind, path, tree_hash, installed_at, origin_kind, origin_path, backup_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(agent_id, path) DO UPDATE SET
         kind = excluded.kind,
         tree_hash = excluded.tree_hash,
         installed_at = excluded.installed_at,
         origin_kind = excluded.origin_kind,
         origin_path = excluded.origin_path,
         backup_id = excluded.backup_id`,
    ).run(
      manifest.agentId,
      MANAGED_KIND,
      path,
      manifest.treeHash,
      record.installedAt,
      record.origin.kind,
      record.origin.path,
      sourceBackupId,
    )
  }

  const outcome = restoreOutcome(manifest.phase, manifest.targetExisted, previous !== undefined)

  if (outcome === 'managed') {
    // An install's backup carries the record it created, so the restored
    // Installation keeps its Origin and installedAt and is Managed at once.
    if (previous === undefined) throw new Error('a managed restore has no record to write')
    upsert(previous)
    return
  }

  if (outcome === 'removed') {
    // The path is gone for every agent that read it, exactly as a remove leaves it.
    db.prepare('DELETE FROM managed_installation WHERE path = ?').run(path)
    return
  }

  // Detected: the files return without inventing a managed record.
  db.prepare('DELETE FROM managed_installation WHERE agent_id = ? AND path = ?').run(manifest.agentId, path)
}

const currentMatchesPlan = (options: ExecuteWriteOptions): boolean => {
  const isPresent = pathExists(options.plan.targetPath)
  if (options.plan.expectedTargetHash === undefined) return !isPresent
  return isPresent && treeHash(options.plan.targetPath) === options.plan.expectedTargetHash
}

export const executeRestore = (options: ExecuteWriteOptions): JournalOutcome => {
  const { db, home, plan } = options
  if (plan.kind !== 'restore') throw new Error(`executeRestore was given a ${plan.kind} plan`)
  if (plan.conflicts.length > 0) throw new BlockedPlanError(plan.conflicts.map((conflict) => conflict.code))
  if (plan.backupId === undefined) throw new Error('a restore plan must name the backup it restores')
  if (plan.restore === undefined) throw new Error('a restore plan must name what it recreates and overwrites')

  // Re-verify immediately before touching the target: the backup may have
  // changed since the preview, and a corrupt one is not a partial restore.
  const verification = verifyBackup(options.backupsRoot, plan.backupId)
  if (!verification.isUsable) {
    throw new BlockedPlanError([conflictForBackupProblem(verification.problem, verification.message).code])
  }
  const { manifest } = verification
  const backupId = plan.backupId

  const now = options.now ?? (() => new Date())
  const stamp = (): string => now().toISOString()

  beginWrite(plan.resourceName)
  const journalId = createWriteId('jrn', now().getTime())
  const stagePath = join(dirname(plan.targetPath), `${STAGE_PREFIX}${journalId}`)
  const replacedPath = replacedStagePath(stagePath)

  try {
    insertJournal(db, {
      id: journalId,
      operation: 'restore',
      agentId: plan.agentId,
      sourceId: plan.sourceId,
      resourceName: plan.resourceName,
      targetPath: storedPath(home, plan.targetPath),
      stagePath: storedPath(home, stagePath),
      expectedSourceHash: manifest.treeHash,
      ...(plan.expectedTargetHash === undefined ? {} : { expectedTargetHash: plan.expectedTargetHash }),
      createdAt: stamp(),
    })
    options.onState?.('planned')
    options.onStep?.(journalId, 'plan')
    options.abort.freezeAt('planned', journalId)

    // The undo backup copies the current target, and a content restore also
    // stages the backup beside it, so the peak is both trees. A pre-write
    // backup of an absent target copies nothing and is the only case with no
    // copy at all.
    const requiredBytes = (isBackupWritingTarget(manifest) ? manifest.totalBytes : 0) + plan.restore.targetBytes
    if (requiredBytes > 0) {
      const available = options.availableBytes?.() ?? availableBytesAt(dirname(plan.targetPath))
      if (available !== null && available < requiredBytes) {
        return failWrite(options, journalId, 'insufficientSpace', `the target volume has ${available} bytes free`)
      }
    }

    // The restore is reversible: the state it replaces is itself a backup, with
    // the record it belonged to so undoing the restore puts that identity back.
    options.onStep?.(journalId, 'backup')
    const backup = captureBackup({
      backupsRoot: options.backupsRoot,
      home,
      plan,
      now,
      previousRecord: readManagedRecord(db, home, manifest.agentId, plan.targetPath),
    })
    advanceJournal(db, journalId, 'backed-up', { now: stamp(), backupId: backup.id })
    options.onState?.('backed-up')
    options.abort.freezeAt('backed-up', journalId)

    options.onStep?.(journalId, 'stage')
    if (isBackupWritingTarget(manifest)) {
      mkdirSync(dirname(plan.targetPath), { recursive: true })
      copyTree(backupFilesPath(options.backupsRoot, backupId), stagePath)
    }
    advanceJournal(db, journalId, 'staged', { now: stamp() })
    options.onState?.('staged')
    options.abort.freezeAt('staged', journalId)

    // The concurrency guard is the target hash re-check before the rename.
    if (!currentMatchesPlan(options)) {
      removeTree(stagePath)
      removeTree(replacedPath)
      return failWrite(options, journalId, 'sourceChanged', 'the target changed between plan and commit')
    }

    // Two renames, so the old target is parked until the new tree lands. If the
    // second fails the first is undone here: a throw at this point must not
    // leave the target missing until the next launch.
    options.onStep?.(journalId, 'swap')
    try {
      if (pathExists(plan.targetPath)) renameSync(plan.targetPath, replacedPath)
      if (isBackupWritingTarget(manifest)) renameSync(stagePath, plan.targetPath)
    } catch (error) {
      if (pathExists(replacedPath) && !pathExists(plan.targetPath)) renameSync(replacedPath, plan.targetPath)
      removeTree(stagePath)
      throw error
    }
    advanceJournal(db, journalId, 'swapped', { now: stamp() })
    options.onState?.('swapped')
    options.abort.freezeAt('swapped', journalId)

    options.onStep?.(journalId, 'verify')
    const isVerified = isBackupWritingTarget(manifest)
      ? treeHash(plan.targetPath) === manifest.treeHash
      : !pathExists(plan.targetPath)

    if (!isVerified) {
      return rollbackAfterFailedVerification(options, journalId, backup.id, replacedPath)
    }

    // The record and the verified state land together (`data.md`): a crash
    // between them would otherwise claim a restore whose identity is missing.
    db.transaction(() => {
      rewriteRestoreRecord(options, manifest, backupId)
      advanceJournal(db, journalId, 'verified', { now: stamp() })
    }).immediate()
    options.onState?.('verified')
    options.abort.freezeAt('verified', journalId)

    options.onStep?.(journalId, 'commit')
    removeTree(replacedPath)
    removeTree(stagePath)
    advanceJournal(db, journalId, 'committed', { now: stamp() })
    options.onState?.('committed')
    options.abort.freezeAt('committed', journalId)
    return { journalId, state: 'committed' }
  } finally {
    endWrite()
  }
}

const rollbackAfterFailedVerification = (
  options: ExecuteWriteOptions,
  journalId: string,
  backupId: string,
  replacedPath: string,
): JournalOutcome => {
  options.onStep?.(journalId, 'rollback')
  try {
    rollbackFromBackup({ backupsRoot: options.backupsRoot, id: backupId, targetPath: options.plan.targetPath })
    removeTree(replacedPath)
    return failWrite(
      options,
      journalId,
      'verificationMismatch',
      'the restored tree did not match the backup and was rolled back',
    )
  } catch (error) {
    advanceJournal(options.db, journalId, 'unresolved', {
      now: (options.now ?? (() => new Date()))().toISOString(),
      failure: failureOf('rollbackFailed', error instanceof Error ? error.message : String(error)),
    })
    options.onState?.('unresolved')
    return { journalId, state: 'unresolved' }
  }
}
