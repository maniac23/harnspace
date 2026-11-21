import type { Database } from 'better-sqlite3'

import type { AgentId } from '../../shared/agents'
import type { ScanResult } from '../../shared/scan'
import { importScan, nextGeneration } from '../db/importer'
import { readManagedBaseline } from '../db/managed'
import type { HomeRoot } from '../paths'
import { scan } from './scan'

/**
 * One launch or on-demand pass, from inputs to a stored result: generation,
 * the durable baseline, the pure scan, then the importer. Nothing else writes
 * `last_scan`, so a screen's rows and the pass that produced them always agree
 * (`data.md`).
 */

export interface ScanRunOptions {
  readonly db: Database
  readonly home: HomeRoot
  readonly selection: readonly AgentId[]
  readonly now?: () => Date
}

export interface ScanRunOutcome {
  readonly result: ScanResult
  readonly imported: boolean
}

export const runScan = (options: ScanRunOptions): ScanRunOutcome => {
  const result = scan({
    home: options.home,
    selection: options.selection,
    baseline: readManagedBaseline(options.db),
    generation: nextGeneration(options.db),
    now: options.now,
  })

  const outcome = importScan(options.db, result)
  return { result, imported: outcome.imported }
}
