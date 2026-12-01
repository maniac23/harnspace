import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

import type { Database } from 'better-sqlite3'

import type { RecoveryAction } from '../../shared/journal'
import type { HomeRoot } from '../paths'
import { treeHash } from '../scan/tree-hash'
import { rollbackFromBackup } from './backup'
import { removeTree } from './copy-tree'
import { failureOf } from './failures'
import { advanceJournal, readUnsettledJournals, type JournalRecord, type JournalState } from './journal'
import { pathExists, replacedStagePath, resolveStoredPath } from './paths'

/**
 * `write-path.md`'s recovery table, run once at launch before the first scan.
 * `verified` is the one state that rolls forward: the files were read back, so
 * only the bookkeeping is missing. Every other non-terminal state rolls back.
 */

export type { RecoveryAction } from '../../shared/journal'

export interface RecoveryResult {
  readonly journalId: string
  readonly operation: JournalRecord['operation']
  readonly from: JournalState
  readonly to: JournalState
  readonly action: RecoveryAction
  /** Only an unresolved recovery names the backup the person must restore. */
  readonly backupId?: string
}

export interface RecoverJournalsOptions {
  readonly db: Database
  readonly home: HomeRoot
  readonly backupsRoot: string
  readonly now?: () => Date
}

const sweepStage = (home: HomeRoot, journal: JournalRecord): void => {
  if (journal.stagePath === undefined) return
  const stagePath = resolveStoredPath(home, journal.stagePath)
  removeTree(stagePath)
  // A restore parks the target it replaces beside the stage; a crash can leave
  // it behind even after the rollback restored the target.
  removeTree(replacedStagePath(stagePath))
}

const rollback = (options: RecoverJournalsOptions, journal: JournalRecord): void => {
  if (journal.backupId === undefined) throw new Error(`no backup names the rollback: ${journal.id}`)

  // The manifest decides whether the target is brought back or removed for
  // being new; both are the same call to the restore primitive.
  rollbackFromBackup({
    backupsRoot: options.backupsRoot,
    id: journal.backupId,
    targetPath: resolveStoredPath(options.home, journal.targetPath),
  })
  sweepStage(options.home, journal)
}

/**
 * A `.tmp-<id>` backup is a copy that never became complete (`backup-format.md`).
 * It is swept whether or not a journal names it, because a crash during the
 * backup itself leaves one under `planned`.
 */
const sweepIncompleteBackups = (backupsRoot: string): void => {
  if (!existsSync(backupsRoot)) return
  for (const name of readdirSync(backupsRoot)) {
    if (name.startsWith('.tmp-')) removeTree(join(backupsRoot, name))
  }
}

const terminalFailure = (options: RecoverJournalsOptions, journal: JournalRecord): void => {
  advanceJournal(options.db, journal.id, 'failed', {
    now: (options.now ?? (() => new Date()))().toISOString(),
    failure: failureOf('interrupted', `the write was interrupted at ${journal.state} and rolled back`),
  })
}

export const recoverJournals = (options: RecoverJournalsOptions): RecoveryResult[] => {
  sweepIncompleteBackups(options.backupsRoot)

  const results: RecoveryResult[] = []

  for (const journal of readUnsettledJournals(options.db)) {
    const from = journal.state

    if (from === 'verified') {
      // A remove's old tree is still in the stage; finishing the write sweeps it.
      sweepStage(options.home, journal)
      advanceJournal(options.db, journal.id, 'committed', {
        now: (options.now ?? (() => new Date()))().toISOString(),
      })
      results.push({ journalId: journal.id, operation: journal.operation, from, to: 'committed', action: 'committed' })
      continue
    }

    try {
      // A crash between the rename and the `swapped` write leaves the journal
      // one state short with the rename already done: an install's target is
      // present at `staged`, a remove's is absent at `backed-up` or `staged`.
      // Reading that from disk is what closes the window the journal cannot.
      const target = resolveStoredPath(options.home, journal.targetPath)
      const isTargetPresent = pathExists(target)
      // A restore's target exists in both the old and the new state, so the
      // hash — not presence — says whether its rename landed unrecorded.
      const currentHash = treeHash(target)
      const isRestoreRenameUnrecorded =
        journal.operation === 'restore' && from === 'staged' && currentHash !== (journal.expectedTargetHash ?? null)
      const isRenameUnrecorded =
        (journal.operation === 'install' && from === 'staged' && isTargetPresent) ||
        (journal.operation === 'remove' && (from === 'backed-up' || from === 'staged') && !isTargetPresent) ||
        isRestoreRenameUnrecorded

      if (from === 'swapped' || isRenameUnrecorded) rollback(options, journal)
      sweepStage(options.home, journal)
      terminalFailure(options, journal)
      results.push({ journalId: journal.id, operation: journal.operation, from, to: 'failed', action: 'failed' })
    } catch (error) {
      advanceJournal(options.db, journal.id, 'unresolved', {
        now: (options.now ?? (() => new Date()))().toISOString(),
        failure: failureOf('recoveryRollbackFailed', error instanceof Error ? error.message : String(error)),
      })
      results.push({
        journalId: journal.id,
        operation: journal.operation,
        from,
        to: 'unresolved',
        action: 'unresolved',
        ...(journal.backupId === undefined ? {} : { backupId: journal.backupId }),
      })
    }
  }

  return results
}
