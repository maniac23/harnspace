import type { Database } from 'better-sqlite3'

import type { ScanResult } from '../../shared/scan'
import type { WriteProgress } from '../../shared/write'
import type { LogSink } from '../diagnostics/log'
import { IpcRefusal } from '../ipc/refusal'
import type { HomeRoot } from '../paths'
import type { ScanService } from '../scan/run'
import type { WriteAbortHook } from './abort'
import { isWriteFailureCode, UNKNOWN_WRITE_FAILURE_CODE, UNKNOWN_WRITE_FAILURE_STEP } from './failures'
import { executeInstall, type ExecuteWriteOptions } from './install'
import { readJournal, type JournalOutcome } from './journal'
import { WriteInProgressError } from './mutex'
import { BlockedPlanError, type WritePlan } from './plan'
import { executeRemove } from './remove'
import { pruneBackupsForWrite } from './retention'
import { executeRestore } from './restore'

/**
 * The seam a write crosses after it has a plan: the journal, the filesystem and
 * the follow-up scan, which is what turns the verified files into a Managed
 * Installation (`data.md`). The preview handshake calls this in M4.
 *
 * A scan and a write never overlap. A scan already running is a refusal, not a
 * queue: the import would otherwise observe the tree mid-rename.
 */

export interface WriteRun {
  readonly outcome: JournalOutcome
  /** The pass that followed a committed write; null when nothing was committed. */
  readonly scan: ScanResult | null
  /** Backups retention deleted after this write, oldest first. */
  readonly pruned: readonly string[]
}

export interface WriteService {
  /** `planId` is present when the call came from the bridge, and names its progress events. */
  install(plan: WritePlan, planId?: string): Promise<WriteRun>
  remove(plan: WritePlan, planId?: string): Promise<WriteRun>
  restore(plan: WritePlan, planId?: string): Promise<WriteRun>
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
  /** `writes:progress`; one event per journal state, before the action it describes. */
  readonly onProgress?: (progress: WriteProgress) => void
  /** Journal steps, terminal state and pruned backups; no plan path ever reaches it. */
  readonly log: LogSink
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

  const run = async (
    plan: WritePlan,
    planId: string | undefined,
    execute: (options: ExecuteWriteOptions) => JournalOutcome,
  ): Promise<WriteRun> => {
    if (options.scans.isRunning()) throw new IpcRefusal('conflict')

    const now = options.now ?? (() => new Date())
    const startedAt = now().getTime()

    let outcome: JournalOutcome
    try {
      outcome = execute({
        db: options.db,
        home: options.home,
        backupsRoot: options.backupsRoot,
        plan,
        abort: options.abort,
        onStep: (journalId, step) => options.log.emit('write-step', { journalId, step }),
        ...(planId === undefined || options.onProgress === undefined
          ? {}
          : {
              onState: (state) => options.onProgress?.({ planId, operation: plan.kind, state }),
            }),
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

    const journal = readJournal(options.db, outcome.journalId)

    if (outcome.state === 'committed') {
      options.log.emit('write-committed', {
        journalId: outcome.journalId,
        durationMs: Math.max(0, now().getTime() - startedAt),
      })
    } else if (outcome.state === 'unresolved') {
      options.log.emit('write-unresolved', {
        journalId: outcome.journalId,
        ...(journal?.backupId === undefined ? {} : { backupId: journal.backupId }),
      })
    } else {
      options.log.emit('write-failed', {
        journalId: outcome.journalId,
        step: journal?.failure?.step ?? UNKNOWN_WRITE_FAILURE_STEP,
        code: isWriteFailureCode(journal?.failure?.code) ? journal.failure.code : UNKNOWN_WRITE_FAILURE_CODE,
        ...(journal?.backupId === undefined ? {} : { backupId: journal.backupId }),
      })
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

    for (const backupId of pruned) options.log.emit('backup-pruned', { backupId })

    return { outcome, scan, pruned }
  }

  return {
    install: (plan, planId) => run(plan, planId, executeInstall),
    remove: (plan, planId) => run(plan, planId, executeRemove),
    restore: (plan, planId) => run(plan, planId, executeRestore),
  }
}
