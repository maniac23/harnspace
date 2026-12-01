import type { Database } from 'better-sqlite3'

import type { ScanResult } from '../../shared/scan'
import { ScanResultSchema } from '../../shared/scan'
import { issuePaths } from '../issue-paths'

/**
 * The only writer of `last_scan`'s payload (`data.md`). The whole result
 * replaces the previous one, and a generation at or below the stored one is
 * rejected without touching the row: the stored value is always a scan result.
 */

export interface ImportOutcome {
  readonly imported: boolean
  readonly storedGeneration: number
}

const storedGeneration = (db: Database): number | null => {
  const row = db.prepare('SELECT generation FROM last_scan WHERE id = 1').get() as { generation: number } | undefined
  return row?.generation ?? null
}

/** The straight answer to "what generation is next?", read-only. */
export const nextGeneration = (db: Database): number => (storedGeneration(db) ?? 0) + 1

export const importScan = (db: Database, result: ScanResult): ImportOutcome => {
  const parsed = ScanResultSchema.parse(result)

  const write = db.transaction((value: ScanResult): ImportOutcome => {
    const current = storedGeneration(db)
    if (current !== null && value.generation <= current) {
      return { imported: false, storedGeneration: current }
    }

    db.prepare(
      `INSERT INTO last_scan (id, generation, started_at, completed_at, payload)
       VALUES (1, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         generation = excluded.generation,
         started_at = excluded.started_at,
         completed_at = excluded.completed_at,
         payload = excluded.payload`,
    ).run(value.generation, value.startedAt, value.completedAt, JSON.stringify(value))

    return { imported: true, storedGeneration: value.generation }
  })

  return write.immediate(parsed)
}

/**
 * `app:resetIndex`'s one write (`data.md`): the derived row goes, and the
 * durable tables — managed records, journal and app_meta — stay. The next scan
 * rebuilds the index from the filesystem and the preserved baseline. Clearing
 * the row also starts a new generation epoch, because the counter lives in it;
 * scans and reset are serialised, so the importer's guard stays meaningful
 * within each epoch.
 */
export const clearIndex = (db: Database): void => {
  db.transaction(() => {
    db.prepare('DELETE FROM last_scan').run()
  }).immediate()
}

export interface ReadIndexOptions {
  /** Called with the schema's issue paths after the bad row has been cleared. */
  readonly onInvalid?: (issues: readonly string[]) => void
}

/**
 * The stored result, or null before the first import. An unparseable or
 * schema-invalid payload cannot be rendered as a partial scan (`data.md`), so
 * it is cleared and reads as no scan: the next pass rebuilds it. The caller
 * logs the issue paths; this module never invents an empty result.
 */
export const readIndex = (db: Database, options: ReadIndexOptions = {}): ScanResult | null => {
  const row = db.prepare('SELECT payload FROM last_scan WHERE id = 1').get() as { payload: string } | undefined
  if (row === undefined) return null

  let value: unknown
  try {
    value = JSON.parse(row.payload)
  } catch {
    db.prepare('DELETE FROM last_scan WHERE id = 1').run()
    options.onInvalid?.(['payload'])
    return null
  }

  const parsed = ScanResultSchema.safeParse(value)
  if (!parsed.success) {
    db.prepare('DELETE FROM last_scan WHERE id = 1').run()
    options.onInvalid?.(issuePaths(parsed.error))
    return null
  }

  return parsed.data
}
