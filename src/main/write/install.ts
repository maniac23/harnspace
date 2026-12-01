import { mkdirSync, renameSync } from 'node:fs'
import { dirname, join } from 'node:path'

import type { Database } from 'better-sqlite3'

import type { JournalState, WriteStep } from '../../shared/write'
import type { HomeRoot } from '../paths'
import { treeHash } from '../scan/tree-hash'
import type { WriteAbortHook } from './abort'
import { captureBackup, rollbackFromBackup, type BackupManifest, type RestorableRecord } from './backup'
import { copyTree, removeTree } from './copy-tree'
import { failureOf, type WriteFailureKey } from './failures'
import { createWriteId } from './ids'
import { advanceJournal, insertJournal, type JournalOutcome } from './journal'
import { beginWrite, endWrite } from './mutex'
import { STAGE_PREFIX, availableBytesAt, pathExists, storedPath } from './paths'
import { BlockedPlanError, type WritePlan } from './plan'
import { MANAGED_KIND } from './records'

/**
 * The install sequence from `write-path.md`: plan, journal, free space, backup,
 * stage, re-check, rename, verify, record. Every step that matters is a journal
 * state, so a crash leaves the old tree or the new one and the next launch
 * knows which.
 */

export interface ExecuteWriteOptions {
  readonly db: Database
  readonly home: HomeRoot
  readonly backupsRoot: string
  readonly plan: WritePlan
  /** Required: only the harness may freeze a write, never a shipped launch. */
  readonly abort: WriteAbortHook
  /**
   * Every journal state as it is written, before the action it describes.
   * Optional because the headless harnesses and the pipeline tests call an
   * executor directly; the service supplies the bridge's progress push.
   */
  readonly onState?: (state: JournalState) => void
  /** The step about to run, written before the action it describes. */
  readonly onStep?: (journalId: string, step: WriteStep) => void
  readonly now?: () => Date
  /** A test seam for the free-space estimate; null means "unknown, let it try". */
  readonly availableBytes?: () => number | null
}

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

const resolveStagePath = (targetPath: string, journalId: string): string =>
  join(dirname(targetPath), `${STAGE_PREFIX}${journalId}`)

const writeManagedRecord = (
  options: ExecuteWriteOptions,
  plan: WritePlan,
  backupId: string,
  installedAt: string,
): void => {
  const origin = plan.origin
  if (origin === undefined) throw new Error('an install plan must name its origin')

  options.db
    .prepare(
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
    )
    .run(
      plan.agentId,
      MANAGED_KIND,
      storedPath(options.home, plan.targetPath),
      plan.expectedSourceHash,
      installedAt,
      origin.kind,
      origin.path,
      backupId,
    )
}

export const executeInstall = (options: ExecuteWriteOptions): JournalOutcome => {
  const { db, home, plan } = options
  if (plan.kind !== 'install') throw new Error(`executeInstall was given a ${plan.kind} plan`)
  if (plan.conflicts.length > 0) throw new BlockedPlanError(plan.conflicts.map((conflict) => conflict.code))
  if (plan.sourcePath === undefined) throw new Error('an install plan must name a source path')
  if (plan.expectedSourceHash === undefined) throw new Error('an install plan must name the source hash')
  if (plan.origin === undefined) throw new Error('an install plan must name its origin')

  const sourcePath = plan.sourcePath
  const expectedHash = plan.expectedSourceHash
  const origin = plan.origin
  const now = options.now ?? (() => new Date())
  const stamp = (): string => now().toISOString()
  // One timestamp is the identity the backup and the record share; a restore
  // must reproduce it exactly, not a later clock read.
  const installedAt = stamp()
  const isSourceStale = (): boolean => treeHash(sourcePath) !== expectedHash

  beginWrite(plan.resourceName)
  const journalId = createWriteId('jrn', now().getTime())
  const stagePath = resolveStagePath(plan.targetPath, journalId)

  try {
    insertJournal(db, {
      id: journalId,
      operation: 'install',
      agentId: plan.agentId,
      sourceId: plan.sourceId,
      resourceName: plan.resourceName,
      targetPath: storedPath(home, plan.targetPath),
      stagePath: storedPath(home, stagePath),
      expectedSourceHash: expectedHash,
      createdAt: stamp(),
    })
    options.onState?.('planned')
    options.onStep?.(journalId, 'plan')
    options.abort.freezeAt('planned', journalId)

    // The backup lives under the data directory and the stage beside the
    // target, so each volume must hold one copy of the source.
    const targetAvailable = options.availableBytes?.() ?? availableBytesAt(dirname(plan.targetPath))
    if (targetAvailable !== null && targetAvailable < plan.totalBytes) {
      return failWrite(options, journalId, 'insufficientSpace', `the target volume has ${targetAvailable} bytes free`)
    }
    const backupsAvailable = availableBytesAt(options.backupsRoot)
    if (backupsAvailable !== null && backupsAvailable < plan.totalBytes) {
      return failWrite(options, journalId, 'insufficientSpace', `the backups volume has ${backupsAvailable} bytes free`)
    }

    // A stale plan must fail before a backup of the wrong tree is kept.
    if (isSourceStale()) {
      return failWrite(options, journalId, 'sourceChanged', 'the source changed between plan and commit')
    }

    // The backup is the state the install creates, so a later restore can put
    // the Managed tree back. It is taken before the rename, so the target is
    // untouched; a failed copy aborts with nothing written.
    const record: RestorableRecord = { origin, installedAt, treeHash: expectedHash }
    options.onStep?.(journalId, 'backup')
    const backup = captureBackup({
      backupsRoot: options.backupsRoot,
      home,
      plan,
      copyFrom: sourcePath,
      phase: 'after',
      previousRecord: record,
      now,
    })
    advanceJournal(db, journalId, 'backed-up', { now: stamp(), backupId: backup.id })
    options.onState?.('backed-up')
    options.abort.freezeAt('backed-up', journalId)

    // An absent native skill source is a plan warning, and this is what makes
    // it true; staging is already a sibling of the target, so it needs the same
    // parent anyway.
    options.onStep?.(journalId, 'stage')
    mkdirSync(dirname(plan.targetPath), { recursive: true })
    copyTree(sourcePath, stagePath)
    advanceJournal(db, journalId, 'staged', { now: stamp() })
    options.onState?.('staged')
    options.abort.freezeAt('staged', journalId)

    // The concurrency guard is a hash re-check immediately before the rename.
    if (isSourceStale()) {
      removeTree(stagePath)
      return failWrite(options, journalId, 'sourceChanged', 'the source changed between plan and commit')
    }

    if (pathExists(plan.targetPath)) {
      removeTree(stagePath)
      return failWrite(options, journalId, 'targetAppeared', 'the target appeared between plan and commit')
    }

    options.onStep?.(journalId, 'swap')
    renameSync(stagePath, plan.targetPath)
    advanceJournal(db, journalId, 'swapped', { now: stamp() })
    options.onState?.('swapped')
    options.abort.freezeAt('swapped', journalId)

    options.onStep?.(journalId, 'verify')
    if (treeHash(plan.targetPath) !== expectedHash) {
      return rollbackAfterFailedVerification(options, journalId, backup, stagePath)
    }

    // The transition and the record land together (`data.md`): a crash between
    // them would otherwise leave a record for a write that never verified.
    db.transaction(() => {
      writeManagedRecord(options, plan, backup.id, installedAt)
      advanceJournal(db, journalId, 'verified', { now: stamp() })
    }).immediate()
    options.onState?.('verified')
    options.abort.freezeAt('verified', journalId)

    options.onStep?.(journalId, 'commit')
    advanceJournal(db, journalId, 'committed', { now: stamp() })
    options.onState?.('committed')
    options.abort.freezeAt('committed', journalId)
    removeTree(stagePath)
    return { journalId, state: 'committed' }
  } finally {
    endWrite()
  }
}

const rollbackAfterFailedVerification = (
  options: ExecuteWriteOptions,
  journalId: string,
  backup: BackupManifest,
  stagePath: string,
): JournalOutcome => {
  options.onStep?.(journalId, 'rollback')
  try {
    if (backup.targetExisted) {
      rollbackFromBackup({ backupsRoot: options.backupsRoot, id: backup.id, targetPath: options.plan.targetPath })
    } else {
      removeTree(options.plan.targetPath)
    }
    removeTree(stagePath)
    return failWrite(
      options,
      journalId,
      'verificationMismatch',
      'the written tree did not match the plan and was rolled back',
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
