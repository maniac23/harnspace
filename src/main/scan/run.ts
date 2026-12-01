import type { Database } from 'better-sqlite3'

import type { AgentId } from '../../shared/agents'
import type { ScanProgress } from '../../shared/ipc/events'
import type { ScanFailureCode } from '../../shared/ipc/state'
import type { InstallationStatus, ResourceKind, ScanResult } from '../../shared/scan'
import { INSTALLATION_STATUSES } from '../../shared/scan'
import { importScan, nextGeneration } from '../db/importer'
import { readManagedBaseline } from '../db/managed'
import type { LogSink } from '../diagnostics/log'
import { IpcRefusal } from '../ipc/refusal'
import type { HomeRoot } from '../paths'
import type { Caps } from './caps'
import type { SourceRead } from './collect'
import { scan, scanCancellable, type ManagedBaseline } from './scan'

/**
 * The one thing that turns an input into a stored result: generation, the
 * durable baseline, the pure scan, then the importer. Nothing else writes
 * `last_scan`, so a screen's rows and the pass that produced them always agree
 * (`data.md`).
 *
 * Two drivers share the pass. `runNow` is the launch pass: one synchronous
 * drain, because the first paint must already carry its rows. `start` is the
 * on-demand pass (a rescan, Setup, a selection change, a reset): it yields
 * between sources, streams progress and can be cancelled. A cancelled pass is
 * discarded — no import, no push — and a generation at or below the stored one
 * writes and pushes nothing.
 *
 * `start` resolves once the pass has started, not when it finishes: progress
 * has no terminal event, and the state push (or `cancel`) is what settles a
 * display. A pass that throws is logged and pushes the unchanged state, so a
 * failure cannot strand a busy screen.
 */

/** A pass has no channel of its own; `main` names the boot's source the same way. */
const SCAN_LOG_SOURCE = 'scan'

/** `diagnostics.md` caps per-problem detail at twenty lines per pass. */
const MAX_PROBLEM_LINES = 20

interface ScanTelemetry {
  readonly onSourceRead: (read: SourceRead) => void
  /** One `scan-problems-truncated` when the cap dropped detail, otherwise nothing. */
  readonly finish: () => void
}

/**
 * The per-problem detail a pass is allowed to write. A source error is one
 * line; every problem, including the one the error carries, is a `scan-problem`
 * until the cap, and the omission is reported once with its real count.
 */
const createScanTelemetry = (log: LogSink, generation: number): ScanTelemetry => {
  let seen = 0
  let emitted = 0
  let hasFinished = false

  return {
    onSourceRead: ({ agentId, source, result }) => {
      if (result.status === 'unreadable') {
        const code =
          result.problems.find((problem) => problem.code === 'source-unreadable')?.code ??
          result.problems[0]?.code ??
          'source-unreadable'
        log.emit('scan-source-error', {
          generation,
          agent: agentId,
          source: source.id,
          code,
        })
      }

      for (const problem of result.problems) {
        seen += 1
        if (emitted >= MAX_PROBLEM_LINES) continue
        emitted += 1
        log.emit('scan-problem', {
          code: problem.code,
          agent: agentId,
          source: source.id,
          path: problem.path,
        })
      }
    },
    // A cancelled or thrown pass has already written up to the cap, so the
    // omission still has to be named once, on every exit path.
    finish: () => {
      if (hasFinished) return
      hasFinished = true
      if (seen > MAX_PROBLEM_LINES) log.emit('scan-problems-truncated', { omitted: seen - MAX_PROBLEM_LINES })
    },
  }
}

export interface ScanRunOutcome {
  readonly result: ScanResult
  readonly imported: boolean
}

export interface ScanServiceOptions {
  readonly db: Database
  readonly home: HomeRoot
  readonly log: LogSink
  /** Read at the start of every pass, so a selection change scopes the next one. */
  readonly selection: () => readonly AgentId[]
  readonly onProgress: (progress: ScanProgress) => void
  /** An import happened, so the caller composes and pushes the newer state. */
  readonly onImported: () => void
  /**
   * The pass threw. Progress has no terminal event, so the caller records the
   * closed failure and pushes the state — the bump is what ends a busy display
   * (`ipc.md`). The generation is the attempt's, which a failed import never
   * stores.
   */
  readonly onFailed: (generation: number, code: ScanFailureCode) => void
  readonly now?: () => Date
  readonly caps?: Caps
  /** The await between checkpoints; a test injects one it can hold open. */
  readonly turn?: () => Promise<void>
}

export interface ScanService {
  /** The launch pass: synchronous, so the first paint has its rows. */
  runNow(): ScanRunOutcome
  /**
   * Start an on-demand pass and resolve once it has started, not once it has
   * finished. Refuses while one runs unless `supersede` is set — main's own
   * schedule (a selection change, a reset) cancels the pass in flight instead
   * of queueing.
   */
  start(options?: StartScanOptions): Promise<void>
  /** Ask the running pass to stop, and resolve once nothing further will be emitted. */
  cancel(): Promise<void>
  /** Resolve when the pass that is running now has settled; no pass means now. */
  whenSettled(): Promise<void>
  isRunning(): boolean
}

export interface StartScanOptions {
  readonly supersede?: boolean
}

interface RunningScan {
  readonly generation: number
  readonly controller: AbortController
  readonly promise: Promise<void>
}

export const createScanService = (options: ScanServiceOptions): ScanService => {
  let current: RunningScan | null = null

  const begin = (): { generation: number; baseline: readonly ManagedBaseline[] } => {
    const generation = nextGeneration(options.db)
    options.log.emit('scan-start', { generation, agents: options.selection() })
    return { generation, baseline: readManagedBaseline(options.db) }
  }

  /** Import, or record why the stored truth is newer. True means a newer state exists. */
  const store = (result: ScanResult): boolean => {
    const outcome = importScan(options.db, result)
    if (outcome.imported) return true
    options.log.emit('import-stale-generation', { generation: result.generation, stored: outcome.storedGeneration })
    return false
  }

  const complete = (result: ScanResult): void => {
    options.log.emit('scan-complete', {
      generation: result.generation,
      durationMs: Math.max(0, Date.parse(result.completedAt) - Date.parse(result.startedAt)),
      counts: countKinds(result),
      statuses: countStatuses(result),
      problems: result.problems.length,
    })
  }

  /**
   * The closed failure event names the attempted generation and the phase; the
   * handler error keeps the technical detail. `scan-failed` carries no message,
   * path or file content (`diagnostics.md`).
   */
  const recordFailure = (generation: number, code: ScanFailureCode, error: unknown): void => {
    options.log.emit('scan-failed', { generation, code })
    options.log.emit('handler-error', {
      channel: SCAN_LOG_SOURCE,
      code: 'internal',
      message: error instanceof Error ? error.message : 'unknown',
      stack: error instanceof Error ? error.stack : undefined,
    })
    options.onFailed(generation, code)
  }

  const runNow = (): ScanRunOutcome => {
    const { generation, baseline } = begin()
    const telemetry = createScanTelemetry(options.log, generation)
    let code: ScanFailureCode = 'scan-failed'
    try {
      const result = scan({
        home: options.home,
        selection: options.selection(),
        baseline,
        generation,
        now: options.now,
        caps: options.caps,
        onSourceRead: telemetry.onSourceRead,
      })
      telemetry.finish()
      complete(result)
      code = 'import-failed'
      // No window exists at launch, so the caller counts the revision instead
      // of receiving a push (`composition.ts`).
      return { result, imported: store(result) }
    } catch (error) {
      telemetry.finish()
      recordFailure(generation, code, error)
      throw error
    }
  }

  const start = (startOptions: StartScanOptions = {}): Promise<void> => {
    const running = current
    if (running !== null) {
      if (startOptions.supersede !== true) return Promise.reject(new IpcRefusal('conflict'))
      running.controller.abort()
      return running.promise.then(() => start(startOptions))
    }

    const { generation, baseline } = begin()
    const telemetry = createScanTelemetry(options.log, generation)
    const controller = new AbortController()
    let settle: () => void = () => {}
    const promise = new Promise<void>((resolve) => {
      settle = resolve
    })

    current = { generation, controller, promise }

    void (async () => {
      let code: ScanFailureCode = 'scan-failed'
      try {
        const result = await scanCancellable({
          home: options.home,
          selection: options.selection(),
          baseline,
          generation,
          now: options.now,
          caps: options.caps,
          isCancelled: () => controller.signal.aborted,
          onProgress: options.onProgress,
          onSourceRead: telemetry.onSourceRead,
          turn: options.turn,
        })

        // A cancel that arrived during assembly still wins: the import is the
        // last checkpoint, so a cancelled pass writes nothing.
        if (result === null || controller.signal.aborted) {
          telemetry.finish()
          options.log.emit('scan-cancel', { generation })
          return
        }

        telemetry.finish()
        complete(result)
        code = 'import-failed'
        if (store(result)) options.onImported()
      } catch (error) {
        telemetry.finish()
        recordFailure(generation, code, error)
      } finally {
        current = null
        settle()
      }
    })()

    return Promise.resolve()
  }

  const cancel = async (): Promise<void> => {
    const running = current
    if (running === null) return

    running.controller.abort()
    await running.promise
  }

  const whenSettled = (): Promise<void> => current?.promise ?? Promise.resolve()

  return { runNow, start, cancel, whenSettled, isRunning: () => current !== null }
}

const countKinds = (result: ScanResult): Record<ResourceKind, number> => {
  const counts: Record<ResourceKind, number> = { skill: 0, plugin: 0, mcp: 0 }
  for (const installation of result.installations) {
    if (installation.shadowedBy === undefined) counts[installation.kind] += 1
  }
  return counts
}

const countStatuses = (result: ScanResult): Record<InstallationStatus, number> => {
  const statuses: Record<InstallationStatus, number> = { detected: 0, managed: 0, drifted: 0, broken: 0 }
  for (const status of INSTALLATION_STATUSES) {
    statuses[status] = result.installations.filter((installation) => installation.status === status).length
  }
  return statuses
}
