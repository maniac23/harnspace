import { existsSync, mkdirSync, renameSync } from 'node:fs'
import { basename, dirname, extname, join } from 'node:path'

import BetterSqlite3, { type Database } from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'

import { SCHEMA_VERSION } from './schema-version'

export type OpenIndexResult =
  | {
      readonly kind: 'ready'
      readonly db: Database
      /** Migrations applied by this launch, appended to the ledger. */
      readonly applied: number
      /** The path a corrupt or newer file was moved to, or null. */
      readonly quarantined: string | null
      /** The file version that was reset, when the reset was chosen. */
      readonly versionSkew?: number
    }
  | { readonly kind: 'version-skew'; readonly fileVersion: number }
  | { readonly kind: 'failed'; readonly code: string }

export interface OpenIndexOptions {
  /** The database file, `index.sqlite` under `userData` in the app. */
  readonly file: string
  /** The generated `drizzle/` folder: `extraResources` when packaged. */
  readonly migrationsFolder: string
  /** Injected so tests can name the quarantined file deterministically. */
  readonly now?: () => Date
  /**
   * Asked only when the file is newer than this app. Returning true moves the
   * file aside and starts fresh; the app never resets without an answer.
   */
  readonly onVersionSkew?: (fileVersion: number) => boolean
}

export const openIndexDatabase = (options: OpenIndexOptions): OpenIndexResult => {
  const now = options.now ?? (() => new Date())
  mkdirSync(dirname(options.file), { recursive: true, mode: 0o700 })

  let db: Database | undefined

  try {
    const fileVersion = probeUserVersion(options.file)
    if (fileVersion !== null && fileVersion > SCHEMA_VERSION) {
      if (options.onVersionSkew?.(fileVersion) !== true) return { kind: 'version-skew', fileVersion }

      const quarantined = quarantineIndex({ file: options.file, reason: `v${fileVersion}`, now })
      db = new BetterSqlite3(options.file)
      const applied = applyMigrations(db, options.migrationsFolder)
      return { kind: 'ready', db, applied, quarantined, versionSkew: fileVersion }
    }

    db = new BetterSqlite3(options.file)
    const applied = applyMigrations(db, options.migrationsFolder)
    return { kind: 'ready', db, applied, quarantined: null }
  } catch (error) {
    if (!isCorruption(error)) {
      if (isOpen(db)) db.close()
      return { kind: 'failed', code: errorCode(error) }
    }

    // A corrupt file cannot be repaired and the index is disposable, so it is
    // moved aside and a fresh one is opened. The rename is the disclosure.
    try {
      const quarantined = quarantineIndex({ file: options.file, reason: 'corrupt', now })
      db = new BetterSqlite3(options.file)
      const applied = applyMigrations(db, options.migrationsFolder)
      return { kind: 'ready', db, applied, quarantined }
    } catch (secondFailure) {
      return { kind: 'failed', code: errorCode(secondFailure) }
    }
  }
}

/**
 * Read `user_version` without giving the connection a chance to write. A newer
 * file must not be checkpointed, migrated or touched, so it is opened read-only
 * when it exists; a WAL file that cannot be read that way falls back to a normal
 * open, which still runs no statement that writes.
 */
const probeUserVersion = (file: string): number | null => {
  if (!existsSync(file)) return null

  try {
    const probe = new BetterSqlite3(file, { readonly: true })
    try {
      return readUserVersion(probe)
    } finally {
      probe.close()
    }
  } catch (error) {
    if (isCorruption(error)) throw error
    const probe = new BetterSqlite3(file)
    try {
      return readUserVersion(probe)
    } finally {
      probe.close()
    }
  }
}

/** One migration sequence, used for a fresh file and for the post-quarantine retry. */
const applyMigrations = (db: Database, migrationsFolder: string): number => {
  configure(db)
  const before = countAppliedMigrations(db)
  migrate(drizzle(db), { migrationsFolder })
  db.pragma(`user_version = ${SCHEMA_VERSION}`)
  return countAppliedMigrations(db) - before
}

export interface QuarantineOptions {
  readonly file: string
  readonly reason: 'corrupt' | `v${number}`
  readonly now?: () => Date
}

/**
 * Rename the file and its `-wal`/`-shm` siblings aside and return the new base
 * path. A quarantined file is never deleted: for a version reset it is the way
 * back to a newer app, and for corruption it is the only copy of the baseline.
 */
export const quarantineIndex = (options: QuarantineOptions): string => {
  const now = options.now ?? (() => new Date())
  const directory = dirname(options.file)
  const extension = extname(options.file)
  const stem = basename(options.file, extension)
  const stamp = now().toISOString().replaceAll(':', '-').replaceAll('.', '-')
  const target =
    options.reason === 'corrupt'
      ? join(directory, `${stem}-corrupt-${stamp}${extension}`)
      : join(directory, `${stem}-${options.reason}${extension}`)

  moveWithSiblings(options.file, target)
  return target
}

const moveWithSiblings = (from: string, to: string): void => {
  renameSync(from, to)
  for (const suffix of DATABASE_SIDECARS) {
    try {
      renameSync(`${from}${suffix}`, `${to}${suffix}`)
    } catch {
      // SQLite removes its sidecars on a clean close; only one present at the
      // moment of quarantine is renamed.
    }
  }
}

/** WAL and shared-memory siblings, which must move with the database file. */
const DATABASE_SIDECARS = ['-wal', '-shm'] as const

const configure = (db: Database): void => {
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  db.pragma('busy_timeout = 5000')
}

const readUserVersion = (db: Database): number => Number(db.pragma('user_version', { simple: true }))

const countAppliedMigrations = (db: Database): number => {
  const row = db
    .prepare("SELECT COUNT(*) AS count FROM sqlite_master WHERE type = 'table' AND name = '__drizzle_migrations'")
    .get() as { count: number }

  if (row.count === 0) return 0
  return (db.prepare('SELECT COUNT(*) AS count FROM __drizzle_migrations').get() as { count: number }).count
}

const isOpen = (db: Database | undefined): db is Database => {
  try {
    return db !== undefined && db.open
  } catch {
    return false
  }
}

const isCorruption = (error: unknown): boolean => {
  const code = errorCode(error)
  return code.startsWith('SQLITE_CORRUPT') || code === 'SQLITE_NOTADB'
}

const errorCode = (error: unknown): string => {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const { code } = error as { code?: unknown }
    if (typeof code === 'string') return code
  }
  return error instanceof Error ? error.message : 'unknown'
}

const COMMITTED_RETENTION_DAYS = 30

/**
 * A finished journal entry is history with no reader. `failed` and
 * `unresolved` rows are kept: each may name a backup that still exists, and
 * `unresolved` is a live condition rather than history.
 */
export const pruneCommittedJournal = (db: Database, now: Date = new Date()): number => {
  const cutoff = new Date(now.getTime() - COMMITTED_RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString()
  const result = db.prepare("DELETE FROM journal WHERE state = 'committed' AND updated_at < ?").run(cutoff)
  return result.changes
}
