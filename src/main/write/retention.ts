import { join } from 'node:path'

import type { Database } from 'better-sqlite3'

import { BACKUP_LIMIT } from '../../shared/backups'
import type { ScanResult } from '../../shared/scan'
import type { HomeRoot } from '../paths'
import { listBackups, type BackupManifest } from './backup'
import { removeTree } from './copy-tree'
import { resolveStoredPath } from './paths'

/**
 * `write-path.md`'s retention: twenty backups, global, oldest pruned first,
 * with two exemptions that keep the promise honest. The cap applies to the
 * backups that may be pruned; a journal a crash may still need and the newest
 * backup of a Drifted or Broken path survive even when they are older than the
 * rest.
 */

export { BACKUP_LIMIT }

/**
 * A backup is journal-referenced while a rollback may still need it: a write
 * that has not settled, or an `unresolved` one whose backup is the escape hatch
 * recovery names. A `committed` entry's rollback is done, and a `failed` one
 * already rolled back or never wrote, so neither holds a backup hostage until
 * the journal's own thirty-day retention expires.
 */
const JOURNAL_REFERENCE_STATES = ['planned', 'backed-up', 'staged', 'swapped', 'verified', 'unresolved'] as const

export interface PruneBackupsOptions {
  readonly backupsRoot: string
  /** Newest first, as `listBackups` returns them. */
  readonly backups: readonly BackupManifest[]
  readonly journalReferenced: ReadonlySet<string>
  readonly lastKnownGood: ReadonlySet<string>
  readonly limit?: number
}

export interface PruneBackupsResult {
  /** The ids deleted, oldest first. */
  readonly pruned: readonly string[]
}

export const pruneBackups = (options: PruneBackupsOptions): PruneBackupsResult => {
  const limit = options.limit ?? BACKUP_LIMIT
  const pruned: string[] = []
  let excess = options.backups.length - limit
  if (excess <= 0) return { pruned }

  // Oldest first: an exempt backup is stepped over, and the next oldest pays
  // for the cap instead, so the total stays at the limit whenever enough
  // prunable backups exist.
  for (const backup of [...options.backups].reverse()) {
    if (excess <= 0) break
    if (options.journalReferenced.has(backup.id) || options.lastKnownGood.has(backup.id)) continue

    try {
      removeTree(join(options.backupsRoot, backup.id))
    } catch {
      // A directory that cannot be deleted is left for the next write rather
      // than reported as pruned and silently kept.
      continue
    }
    pruned.push(backup.id)
    excess -= 1
  }

  return { pruned }
}

/** Backups a write in flight, or an unresolved rollback, still names. */
export const journalReferencedBackupIds = (db: Database): Set<string> => {
  const placeholders = JOURNAL_REFERENCE_STATES.map(() => '?').join(', ')
  const rows = db
    .prepare(
      `SELECT backup_id FROM journal
        WHERE backup_id IS NOT NULL AND state IN (${placeholders})`,
    )
    .all(...JOURNAL_REFERENCE_STATES) as { readonly backup_id: string }[]

  return new Set(rows.map((row) => row.backup_id))
}

/**
 * The newest backup of each path whose Installation is currently Drifted or
 * Broken. Those are the backups `Settings → Backups` must still offer, so they
 * are never pruned even when they are the oldest on disk.
 */
export const lastKnownGoodBackupIds = (
  backups: readonly BackupManifest[],
  home: HomeRoot,
  scan: ScanResult | null,
): Set<string> => {
  const atRisk = new Set(
    (scan?.installations ?? [])
      .filter((installation) => installation.status === 'drifted' || installation.status === 'broken')
      .map((installation) => installation.resolvedPath),
  )

  const ids = new Set<string>()
  const covered = new Set<string>()

  // Newest first, so the first backup seen for a path is its last known good.
  for (const backup of backups) {
    const path = resolveStoredPath(home, backup.targetPath)
    if (!atRisk.has(path) || covered.has(path)) continue
    covered.add(path)
    ids.add(backup.id)
  }

  return ids
}

export interface PruneForWriteOptions {
  readonly backupsRoot: string
  readonly db: Database
  readonly home: HomeRoot
  /** The pass after the write, so Drifted and Broken are current. */
  readonly scan: ScanResult | null
}

/** What a committed write reports so the pruned count is visible, not implied. */
export const pruneBackupsForWrite = (options: PruneForWriteOptions): readonly string[] => {
  const backups = listBackups(options.backupsRoot)
  return pruneBackups({
    backupsRoot: options.backupsRoot,
    backups,
    journalReferenced: journalReferencedBackupIds(options.db),
    lastKnownGood: lastKnownGoodBackupIds(backups, options.home, options.scan),
  }).pruned
}
