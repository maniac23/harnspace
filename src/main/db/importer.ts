import type { Database } from 'better-sqlite3'

import type { ScanResult } from '../../shared/scan'
import { ScanResultSchema } from '../../shared/scan'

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

/**
 * The stored result, or null before the first import. An unparseable payload is
 * a corrupt index rather than a partial one (`data.md`); the launch's corrupt
 * path owns that decision, so this throws rather than inventing an empty scan.
 */
export const readIndex = (db: Database): ScanResult | null => {
  const row = db.prepare('SELECT payload FROM last_scan WHERE id = 1').get() as { payload: string } | undefined
  if (row === undefined) return null
  return ScanResultSchema.parse(JSON.parse(row.payload))
}
