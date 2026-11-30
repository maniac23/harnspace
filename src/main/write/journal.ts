import type { Database } from 'better-sqlite3'

import type { AgentId } from '../../shared/agents'
import {
  JOURNAL_STATES,
  WRITE_OPERATIONS,
  WriteReaderSchema,
  type JournalState,
  type WriteOperation,
  type WriteReader,
  type WriteStep,
} from '../../shared/write'

/**
 * The journal's durable states are the wire's too (`shared/write.ts`), because
 * `writes:progress` carries them. Re-exported here so the write path keeps one
 * import for the vocabulary it writes.
 */

export { JOURNAL_STATES, WRITE_OPERATIONS }
export type { JournalState, WriteOperation, WriteReader }

/** The six states the kill harness freezes at. The terminal three are not. */
export const FREEZE_STATES = ['planned', 'backed-up', 'staged', 'swapped', 'verified', 'committed'] as const

export type FreezeState = (typeof FREEZE_STATES)[number]

export interface JournalFailure {
  /** The write path's own step, shared with the execute reply (`shared/write.ts`). */
  readonly step: WriteStep
  readonly code: string
  readonly message: string
}

/** What an executed write returns: its journal id and terminal state. */
export interface JournalOutcome {
  readonly journalId: string
  readonly state: JournalState
}

export interface JournalRecord {
  readonly id: string
  readonly operation: WriteOperation
  readonly agentId: AgentId
  readonly sourceId: string
  readonly resourceName: string
  readonly targetPath: string
  readonly stagePath?: string
  readonly backupId?: string
  readonly expectedSourceHash?: string
  readonly expectedTargetHash?: string
  /** Never optional on a read: a row with no readers reads as `[]`. */
  readonly readers: readonly WriteReader[]
  readonly state: JournalState
  readonly createdAt: string
  readonly updatedAt: string
  readonly failure?: JournalFailure
}

export interface NewJournalEntry {
  readonly id: string
  readonly operation: WriteOperation
  readonly agentId: AgentId
  readonly sourceId: string
  readonly resourceName: string
  readonly targetPath: string
  readonly stagePath?: string
  readonly expectedSourceHash?: string
  readonly expectedTargetHash?: string
  readonly readers?: readonly WriteReader[]
  readonly createdAt: string
}

interface JournalRow {
  readonly id: string
  readonly operation: WriteOperation
  readonly agent_id: string
  readonly source_id: string
  readonly resource_name: string
  readonly target_path: string
  readonly stage_path: string | null
  readonly backup_id: string | null
  readonly expected_source_hash: string | null
  readonly expected_target_hash: string | null
  readonly readers: string | null
  readonly state: JournalState
  readonly created_at: string
  readonly updated_at: string
  readonly failure: string | null
}

/**
 * A reader list is a convenience for diagnosis, not a fact any write depends on,
 * so an unreadable value reads as "no readers recorded" rather than stopping the
 * launch that reconciles the journal.
 *
 * Rows written before `availability` was recorded came from scan installations,
 * which only listed agents whose root existed; they read back as available.
 */
const readReaders = (value: string | null): readonly WriteReader[] => {
  if (value === null) return []
  try {
    const parsed: unknown = JSON.parse(value)
    if (!Array.isArray(parsed)) return []
    return parsed.flatMap((entry) => {
      if (typeof entry !== 'object' || entry === null) return []
      const record = entry as Record<string, unknown>
      const reader = WriteReaderSchema.safeParse({
        ...record,
        availability: record.availability ?? 'available',
      })
      return reader.success ? [reader.data] : []
    })
  } catch {
    return []
  }
}

const fromRow = (row: JournalRow): JournalRecord => ({
  id: row.id,
  operation: row.operation,
  agentId: row.agent_id as AgentId,
  sourceId: row.source_id,
  resourceName: row.resource_name,
  targetPath: row.target_path,
  ...(row.stage_path === null ? {} : { stagePath: row.stage_path }),
  ...(row.backup_id === null ? {} : { backupId: row.backup_id }),
  ...(row.expected_source_hash === null ? {} : { expectedSourceHash: row.expected_source_hash }),
  ...(row.expected_target_hash === null ? {} : { expectedTargetHash: row.expected_target_hash }),
  readers: readReaders(row.readers),
  state: row.state,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  ...(row.failure === null ? {} : { failure: JSON.parse(row.failure) as JournalFailure }),
})

const SELECT_COLUMNS = `id, operation, agent_id, source_id, resource_name, target_path,
  stage_path, backup_id, expected_source_hash, expected_target_hash, readers, state,
  created_at, updated_at, failure`

export const insertJournal = (db: Database, entry: NewJournalEntry): void => {
  db.prepare(
    `INSERT INTO journal
       (id, operation, agent_id, source_id, resource_name, target_path,
        stage_path, expected_source_hash, expected_target_hash, readers, state, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'planned', ?, ?)`,
  ).run(
    entry.id,
    entry.operation,
    entry.agentId,
    entry.sourceId,
    entry.resourceName,
    entry.targetPath,
    entry.stagePath ?? null,
    entry.expectedSourceHash ?? null,
    entry.expectedTargetHash ?? null,
    entry.readers === undefined || entry.readers.length === 0 ? null : JSON.stringify(entry.readers),
    entry.createdAt,
    entry.createdAt,
  )
}

export interface AdvanceJournalOptions {
  readonly now?: string
  readonly backupId?: string
  readonly failure?: JournalFailure
}

export const advanceJournal = (
  db: Database,
  id: string,
  state: JournalState,
  options: AdvanceJournalOptions = {},
): void => {
  const now = options.now ?? new Date().toISOString()
  db.prepare(
    `UPDATE journal
        SET state = ?, updated_at = ?, backup_id = COALESCE(?, backup_id), failure = ?
      WHERE id = ?`,
  ).run(
    state,
    now,
    options.backupId ?? null,
    options.failure === undefined ? null : JSON.stringify(options.failure),
    id,
  )
}

export const readJournal = (db: Database, id: string): JournalRecord | null => {
  const row = db.prepare(`SELECT ${SELECT_COLUMNS} FROM journal WHERE id = ?`).get(id) as JournalRow | undefined
  return row === undefined ? null : fromRow(row)
}

/**
 * The rows Copy diagnostics names: writes that failed or left a live condition.
 * A committed write is history with no diagnostic value, and an in-flight one
 * is described by the progress stream (`docs/architecture/diagnostics.md`).
 */
export const readProblemJournals = (db: Database): JournalRecord[] => {
  const rows = db
    .prepare(
      `SELECT ${SELECT_COLUMNS} FROM journal
        WHERE state IN ('failed', 'unresolved')
        ORDER BY created_at, id`,
    )
    .all() as JournalRow[]
  return rows.map(fromRow)
}

/**
 * Every entry whose outcome is not yet known. `committed`, `failed` and
 * `unresolved` are terminal; the launch reconciles the rest.
 */
export const readUnsettledJournals = (db: Database): JournalRecord[] => {
  const rows = db
    .prepare(
      `SELECT ${SELECT_COLUMNS} FROM journal
        WHERE state IN ('planned', 'backed-up', 'staged', 'swapped', 'verified')
        ORDER BY created_at, id`,
    )
    .all() as JournalRow[]
  return rows.map(fromRow)
}
