import type { Database } from 'better-sqlite3'

import type { ScanResult } from '../../shared/scan'
import { IpcRefusal } from '../ipc/refusal'
import type { HomeRoot } from '../paths'
import type { ScanService } from '../scan/run'
import type { WriteAbortHook } from './abort'
import { executeInstall, type ExecuteWriteOptions } from './install'
import type { WriteOutcome } from './journal'
import { WriteInProgressError } from './mutex'
import { BlockedPlanError, type WritePlan } from './plan'
import { executeRemove } from './remove'
import { pruneBackupsForWrite } from './retention'
import { executeRestore } from './restore'

/**
 * The seam a write crosses after it has a plan: the journal, the filesystem and
 * the follow-up scan, which is what turns the verified files into a Managed
 * Installation (`data.md`). It is headless in M3 and is what the preview
 * handshake calls in M4.
 *
 * A scan and a write never overlap. A scan already running is a refusal, not a
 * queue: the import would otherwise observe the tree mid-rename.
 */

export interface WriteRun {
  readonly outcome: WriteOutcome
  /** The pass that followed a committed write; null when nothing was committed. */
  readonly scan: ScanResult | null
  /** Backups retention deleted after this write, oldest first. */
  readonly pruned: readonly string[]
}

export interface WriteService {
  install(plan: WritePlan): Promise<WriteRun>
  remove(plan: WritePlan): Promise<WriteRun>
  restore(plan: WritePlan): Promise<WriteRun>
}

export interface WriteServiceOptions {
  readonly db: Database
  readonly home: HomeRoot
  readonly backupsRoot: string
  readonly scans: ScanService
  /** The imported index, read after the follow-up pass settles. */
  readonly readScan: () => ScanResult | null
  /** Required: only the kill harness may freeze a write, never a shipped launch. */
  readonly abort: WriteAbortHook
  readonly now?: () => Date
}

export const createWriteService = (options: WriteServiceOptions): WriteService => {
  const followUpScan = async (): Promise<ScanResult | null> => {
    const generation = options.readScan()?.generation ?? -1
    await options.scans.start()
    await options.scans.whenSettled()

    const scan = options.readScan()
    // A cancelled or failed pass imports nothing; reporting the previous scan
    // as this write's result would describe a tree the write just changed.
    return scan !== null && scan.generation > generation ? scan : null
  }

  const run = async (plan: WritePlan, execute: (options: ExecuteWriteOptions) => WriteOutcome): Promise<WriteRun> => {
    if (options.scans.isRunning()) throw new IpcRefusal('conflict')

    let outcome: WriteOutcome
    try {
      outcome = execute({
        db: options.db,
        home: options.home,
        backupsRoot: options.backupsRoot,
        plan,
        abort: options.abort,
        ...(options.now === undefined ? {} : { now: options.now }),
      })
    } catch (error) {
      // The registry's two write refusals, as facts rather than bugs: a plan
      // whose conflicts block it has no execute step (`write-path.md`), and a
      // second write is rejected, never queued (`mutex.ts`).
      if (error instanceof BlockedPlanError) throw new IpcRefusal('not-permitted')
      if (error instanceof WriteInProgressError) throw new IpcRefusal('conflict')
      throw error
    }

    if (outcome.state !== 'committed') return { outcome, scan: null, pruned: [] }
    const scan = await followUpScan()

    // Retention runs after the pass so "Drifted or Broken" is current. A prune
    // that cannot delete a directory is not a failed write, so it is caught:
    // the write is committed and the backup is still listed.
    let pruned: readonly string[] = []
    try {
      pruned = pruneBackupsForWrite({
        backupsRoot: options.backupsRoot,
        db: options.db,
        home: options.home,
        scan: scan ?? options.readScan(),
      })
    } catch {
      pruned = []
    }

    return { outcome, scan, pruned }
  }

  return {
    install: (plan) => run(plan, executeInstall),
    remove: (plan) => run(plan, executeRemove),
    restore: (plan) => run(plan, executeRestore),
  }
}
