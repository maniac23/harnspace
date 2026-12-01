import type { Database } from 'better-sqlite3'

import type { AgentId } from '../shared/agents'
import type { ScanProgress } from '../shared/ipc/events'
import type { AppState, LastScanOutcome, ScanFailureCode, Theme } from '../shared/ipc/state'
import { mcpClipboardJson } from '../shared/mcp'
import { findMcpEntry } from '../shared/mcp-lookup'
import type { ScanResult } from '../shared/scan'
import type { WriteOperation, WriteOutcome, WritePlan, WriteProgress } from '../shared/write'
import { isAgentAvailable } from './adapters/availability'
import { adapters } from './adapters/registry'
import { clearIndex, readIndex } from './db/importer'
import type { LogSink } from './diagnostics/log'
import { renderDiagnosticsSnapshot, type DiagnosticHost } from './diagnostics/snapshot'
import { IpcRefusal } from './ipc/refusal'
import { createInvoker, type ChannelHandlers, type Invoker } from './ipc/registry'
import type { HomeRoot } from './paths'
import { resolveRevealPath } from './reveal'
import type { Caps } from './scan/caps'
import { createScanService } from './scan/run'
import { createSettingsStore } from './settings/store'
import { createAppStateSource } from './state/app-state'
import { toRecoverySummaries } from './state/recoveries'
import { createEnvAbortHook } from './write/abort'
import { listBackupSummaries, resolveBackupDirectory } from './write/backup'
import { removeTree } from './write/copy-tree'
import { readJournal, readProblemJournals } from './write/journal'
import { createPlanStore } from './write/plan-store'
import { createPreviewService } from './write/preview'
import { readManagedRecordAtPath } from './write/records'
import { recoverJournals } from './write/recovery'
import { pruneBackupsForWrite } from './write/retention'
import { createWriteService, type WriteRun, type WriteService } from './write/service'

export interface CompositionOptions {
  readonly db: Database
  readonly log: LogSink
  readonly appVersion: string
  /** The injected agent tree; every scan resolves every source inside it. */
  readonly home: HomeRoot
  /** `backup-format.md`'s root; recovery reads a rollback from here. */
  readonly backupsRoot: string
  /** `shell.showItemInFolder` in the app, a spy in a test. */
  readonly reveal: (path: string) => void
  /** `clipboard.writeText` in the app, a spy in a test. */
  readonly writeClipboard: (text: string) => void
  /** `dialog.showOpenDialog` in the app; the install picker runs inside main. */
  readonly pickDirectory: () => Promise<string | null>
  /** `nativeTheme.themeSource` in the app; a no-op in a headless harness. */
  readonly applyThemeSource: (theme: Theme) => void
  readonly push: (state: AppState) => void
  /** `scan:progress` to the registered windows; a spy in a test. */
  readonly pushProgress: (progress: ScanProgress) => void
  /** `writes:progress` to the registered windows; a spy in a test. */
  readonly pushWriteProgress: (progress: WriteProgress) => void
  /** Injected so a fixture's scan timestamps are deterministic. */
  readonly now?: () => Date
  /** The await between scan checkpoints; a test holds it open to cancel mid-run. */
  readonly turn?: () => Promise<void>
  /** The scan's read caps; a fixture makes one throw to exercise a failed pass. */
  readonly caps?: Caps
  /** The version block Copy diagnostics prints; a test fixes it. */
  readonly host?: DiagnosticHost
  /** Database files quarantined by this launch, so the snapshot can name them. */
  readonly quarantinedPaths?: readonly string[]
}

/**
 * Everything a running app exposes once the index is open: the one invoker
 * every channel crosses, and the write seam the preview handshake will call in
 * M4. The launch keeps the Electron-facing sequence; this keeps the wiring a
 * request crosses, so the launch, a test and the headless harness enter the
 * same interface instead of three copies of it.
 *
 * Once Setup has completed, the launch scan runs here, before the first state
 * is composed, because `discovery.md` starts a scan at launch and the first
 * paint must already carry its rows. On a fresh install no source is read until
 * Setup's fourth step; the state still carries the live folder probe. A window
 * does not exist yet, so a launch pass pushes nothing; `app:state` is the read
 * that delivers it.
 *
 * Main owns the schedule (`ipc.md`): launch, Setup's completion, a selection
 * change after Setup, a reset, and the two scan channels. An on-demand pass
 * settles on its own: `scan:start` replies "started", and the state push or the
 * resolved cancel is what ends its display.
 */
export interface Composition {
  readonly invoker: Invoker
  /** Plan executed unchanged, then the scan that makes its files visible. */
  readonly writes: WriteService
  /** Main decides the first route from this flag, before the window exists. */
  readonly isSetupCompleted: () => boolean
}

export const createComposition = (options: CompositionOptions): Composition => {
  // Before anything is scanned: an interrupted write is reconciled from the
  // journal first, so the first pass sees the tree recovery left behind. The
  // results are kept for this launch's state; the renderer decides how to say
  // what happened (`docs/architecture/write-path.md`, Recovery at launch).
  const recovered = recoverJournals({
    db: options.db,
    home: options.home,
    backupsRoot: options.backupsRoot,
  })
  const recoveries = toRecoverySummaries(recovered)
  for (const recovery of recoveries) {
    options.log.emit('journal-recovery', {
      journalId: recovery.journalId,
      from: recovery.from,
      to: recovery.to,
    })
  }

  const settings = createSettingsStore({
    db: options.db,
    log: options.log,
    // Before Setup completes, the selection follows the directories that exist.
    // Nothing is stored until the person toggles an agent or finishes Setup.
    defaultSelection: () =>
      adapters
        .filter((adapter) => isAgentAvailable(adapter.descriptor, options.home))
        .map((adapter) => adapter.descriptor.agentId),
  })

  // Native appearance is part of the saved state, not the OS default: set it
  // before the launch creates its window, so vibrancy and the traffic lights
  // are already themed for the first frame.
  options.applyThemeSource(settings.read().settings.theme)

  /**
   * The backups retention has pruned during this launch. The write sheet shows
   * the count in its outcome, but the follow-up scan's push normally closes
   * that sheet before the reply lands, so the Backups screen needs the same
   * fact from the state (`write-path.md`, Retention).
   */
  let backupsPruned = 0

  /**
   * `ipc.md`'s "a scan and a write never overlap", from this side: a rescan or a
   * reset arriving while a write runs is a refusal, not something that cancels
   * the write or observes a tree mid-rename. The write service also refuses a
   * scan it notices; this flag is what names the write half explicitly.
   */
  let isWriting = false

  // The app injects the real version block; a test or the headless harness gets
  // an honest placeholder rather than importing Electron here.
  const host: DiagnosticHost = options.host ?? {
    electron: 'unknown',
    chromium: 'unknown',
    node: process.versions.node,
    macOS: 'unknown',
    arch: process.arch,
    locale: 'unknown',
    isPackaged: false,
  }

  /**
   * The failed pass that has not been superseded by an import. A failure never
   * touches `last_scan`, so the stored index keeps the last good rows; this
   * field is the only place the attempted generation survives (`ipc.md`).
   */
  let scanFailure: { readonly generation: number; readonly code: ScanFailureCode } | null = null

  /**
   * Every read of the durable index crosses here. A payload that fails its
   * schema is cleared by the importer and named by issue path; it is never
   * rendered as a partial or empty scan (`data.md`, `diagnostics.md`).
   */
  const readStoredScan = (): ScanResult | null =>
    readIndex(options.db, { onInvalid: (issues) => options.log.emit('state-invalid', { issues }) })

  const readScanOutcome = (): LastScanOutcome | null => {
    if (scanFailure !== null) {
      return { kind: 'failed', generation: scanFailure.generation, code: scanFailure.code }
    }
    const scan = readStoredScan()
    return scan === null ? null : { kind: 'ok', generation: scan.generation }
  }

  const state = createAppStateSource({
    settings,
    appVersion: options.appVersion,
    adapters: adapters.map((adapter) => adapter.descriptor),
    readAvailability: () =>
      adapters.map((adapter) => ({
        agentId: adapter.descriptor.agentId,
        isAvailable: isAgentAvailable(adapter.descriptor, options.home),
      })),
    readScan: () => readStoredScan(),
    readScanOutcome,
    readBackups: () => listBackupSummaries(options.backupsRoot),
    readBackupsPruned: () => backupsPruned,
    readRecoveries: () => recoveries,
  })

  // Previews are main's, not the renderer's: a plan lives here under an id that
  // is spent on execute (`ipc.md`, The write handshake). Any import invalidates
  // every outstanding one, which is why the scan service owns the clear.
  const plans = createPlanStore({
    now: () => (options.now ?? (() => new Date()))().getTime(),
  })

  const previews = createPreviewService({
    home: options.home,
    backupsRoot: options.backupsRoot,
    adapters: adapters.map((adapter) => adapter.descriptor),
    readScan: () => readStoredScan(),
    plans,
    log: options.log,
    pickDirectory: options.pickDirectory,
    readManagedOrigin: (agentId, targetPath) =>
      readManagedRecordAtPath(options.db, options.home, agentId, targetPath)?.origin,
  })

  const scans = createScanService({
    db: options.db,
    home: options.home,
    log: options.log,
    selection: () => settings.read().settings.agentSelection,
    onProgress: options.pushProgress,
    onImported: () => {
      scanFailure = null
      plans.invalidateAll()
      options.push(state.markChanged())
    },
    onFailed: (generation, code) => {
      scanFailure = { generation, code }
      options.push(state.markChanged())
    },
    now: options.now,
    turn: options.turn,
    caps: options.caps,
  })

  // Read the stored payload before the launch pass can overwrite it, so a
  // hand-corrupted row is named and cleared even on a launch that rescans.
  readStoredScan()

  // Setup is disclosure first: before it has completed, nothing may read a
  // source file. The state still carries the live availability probe, so Setup
  // can say what exists without a scan result (`scan` stays null until its own
  // fourth step). From the second launch onward this is the launch scan that
  // lets the first paint carry the warm index.
  if (settings.read().setupCompleted) {
    try {
      const launch = scans.runNow()
      if (launch.imported) state.markChanged()
    } catch {
      // The launch pass recorded its closed outcome and kept the last good
      // index. No window exists yet, so its push has nowhere to land;
      // `app:state` is what delivers the state.
    }
  }

  /**
   * Main's own schedule — a selection change, Setup's completion — wants the
   * next pass to supersede one in flight, but never to run beside a write. When
   * a write holds the app the request is remembered and started once the write
   * settles; `scan:start` itself still refuses rather than queueing.
   */
  let isDeferredScanPending = false
  const startScheduledScan = (): void => {
    if (isWriting) {
      isDeferredScanPending = true
      return
    }
    void scans.start({ supersede: true }).catch(() => {})
  }

  // Retention also settles a backlog from earlier launches. It runs after the
  // launch pass because the two exemptions need current statuses; a prune that
  // cannot finish is not a reason to fail the launch.
  try {
    const pruned = pruneBackupsForWrite({
      backupsRoot: options.backupsRoot,
      db: options.db,
      home: options.home,
      scan: readStoredScan(),
    })
    for (const backupId of pruned) options.log.emit('backup-pruned', { backupId })
    backupsPruned += pruned.length
  } catch {
    // Left for the next committed write, which prunes after its own pass.
  }

  const writes = createWriteService({
    db: options.db,
    home: options.home,
    backupsRoot: options.backupsRoot,
    scans,
    readScan: () => readStoredScan(),
    abort: createEnvAbortHook(),
    onProgress: options.pushWriteProgress,
    log: options.log,
    ...(options.now === undefined ? {} : { now: options.now }),
  })

  /**
   * Execute consumes the id before touching disk, invalidates every other
   * preview because a write is starting, and answers with the closed outcome:
   * a committed status, or the failing step and the backup that undo names.
   */
  const executePlan = async (planId: string): Promise<WriteOutcome> => {
    // A scan and a write never overlap (`ipc.md`). Checking before the claim
    // leaves a valid preview usable once the scan finishes.
    if (scans.isRunning()) throw new IpcRefusal('conflict')

    const claim = plans.take(planId)
    if (claim.kind === 'stale') {
      options.log.emit('plan-stale', { planId, reason: claim.reason })
      throw new IpcRefusal('plan-stale')
    }
    const plan = claim.plan
    if (plan.conflicts.length > 0) throw new IpcRefusal('not-permitted')

    plans.invalidateAll()

    // One executor per operation: the plan's kind is the only branch, and the
    // map keeps a fourth operation from becoming a fourth nested conditional.
    const executors: Record<WriteOperation, (value: WritePlan, id: string) => Promise<WriteRun>> = {
      install: writes.install,
      remove: writes.remove,
      restore: writes.restore,
    }

    isWriting = true
    let run: WriteRun
    try {
      run = await executors[plan.kind](plan, planId)
    } finally {
      isWriting = false
      // A selection or Setup change that arrived mid-write scoped no pass yet.
      if (isDeferredScanPending) {
        isDeferredScanPending = false
        void scans.start({ supersede: true }).catch(() => {})
      }
    }

    if (run.outcome.state === 'committed') {
      if (run.pruned.length > 0) {
        backupsPruned += run.pruned.length
        options.push(state.markChanged())
      }
      return { status: 'committed', pruned: run.pruned.length }
    }

    const journal = readJournal(options.db, run.outcome.journalId)
    return {
      status: 'failed',
      journalId: run.outcome.journalId,
      step: journal?.failure?.step ?? 'commit',
      ...(journal?.backupId === undefined ? {} : { backupId: journal.backupId }),
    }
  }

  const handlers: ChannelHandlers = {
    'app:state': () => state.current(),
    'app:completeSetup': async () => {
      settings.completeSetup()
      options.push(state.markChanged())

      // Setup's own fourth step is the initial scan, and a selection changed on
      // step 2 starts nothing while Setup is incomplete. Let a pass already
      // running (that fourth step) settle before deciding, so Finish after Start
      // scan does not cancel and immediately restart the same work.
      await scans.whenSettled()
      const scan = readStoredScan()
      const selection = settings.read().settings.agentSelection
      if (scan === null || !scanCoversSelection(scan, selection)) startScheduledScan()
      return null
    },
    'app:resetIndex': async () => {
      // Derived data only: the baseline, journal, settings and backups are what
      // make statuses survive the rebuild (`data.md`). The reset is explicit, so
      // it supersedes a pass in flight rather than refusing, and it answers
      // once the rebuild's own pass has settled. A write is the other half of
      // the overlap rule, and it is never cancelled by a reset.
      if (isWriting) throw new IpcRefusal('conflict')
      await scans.cancel()
      clearIndex(options.db)
      scanFailure = null
      options.push(state.markChanged())
      await scans.start({ supersede: true })
      await scans.whenSettled()
      return null
    },
    'scan:start': async () => {
      if (isWriting) throw new IpcRefusal('conflict')
      await scans.start()
      return null
    },
    'scan:cancel': async () => {
      await scans.cancel()
      return null
    },
    'writes:previewInstall': (input) => previews.install(input),
    'writes:previewRemove': (input) => previews.remove(input),
    'writes:previewRestore': (input) => previews.restore(input),
    'writes:execute': ({ planId }) => executePlan(planId),
    'backups:delete': ({ backupId }) => {
      // Deleting by hand is permanent and confirmed in the renderer; main only
      // resolves the id to its directory and removes the manifest and mirrored
      // tree together (`backup-format.md`, Retention and deletion). A `.tmp-`
      // directory is an unfinished copy, never a listed backup.
      const path = resolveBackupDirectory(options.backupsRoot, backupId)
      if (path === null) throw new IpcRefusal('not-found')
      removeTree(path)
      options.push(state.markChanged())
      return null
    },
    'settings:set': async (patch) => {
      const before = settings.read().settings
      const next = state.applySettingsPatch(patch)
      options.push(next)
      if (next.settings.theme !== before.theme) options.applyThemeSource(next.settings.theme)

      // A selection change after Setup scopes the next pass: deselected agents
      // are never read, so they cannot leak into a count (`discovery.md`). A
      // pass already running would still hold the old selection, so it is
      // superseded rather than allowed to import stale counts. A write in
      // flight defers the pass until it settles, never overlapping it.
      if (hasSelectionChanged(before.agentSelection, next.settings.agentSelection) && settings.read().setupCompleted) {
        startScheduledScan()
      }
      return null
    },
    'system:reveal': (target) => {
      const path = resolveRevealPath(target, {
        home: options.home,
        scan: () => readStoredScan(),
        backupsRoot: options.backupsRoot,
      })
      if (path === null) throw new IpcRefusal('not-found')
      options.reveal(path)
      return null
    },
    'mcp:copyJson': (request) => {
      // Capabilities are the only source of affordances: an adapter without the
      // snippet view has nothing to copy, and the refusal is the same fact the
      // disabled button would carry (`adapters.md`).
      const adapter = adapters.find((candidate) => candidate.descriptor.agentId === request.agentId)
      if (adapter?.descriptor.capabilities.mcpView !== 'snippet') throw new IpcRefusal('not-permitted')

      const entry = findMcpEntry(readStoredScan(), request.agentId, request.name)
      if (entry === null) throw new IpcRefusal('not-found')
      options.writeClipboard(mcpClipboardJson(entry))
      return null
    },
    'diagnostics:copySnapshot': () => {
      // The clipboard is the only destination. A write that throws is an
      // `internal` through the registry, which is the one failure the caller can
      // report; the snapshot is never written to a file (`diagnostics.md`).
      const text = renderDiagnosticsSnapshot({
        appVersion: options.appVersion,
        host,
        state: state.current(),
        home: options.home,
        logFile: options.log.file,
        sessionId: options.log.sessionId,
        journalFailures: readProblemJournals(options.db),
        quarantinedPaths: options.quarantinedPaths ?? [],
      })
      options.writeClipboard(text)
      return null
    },
  }

  const invoker = createInvoker({ handlers, log: options.log })
  return { invoker, writes, isSetupCompleted: () => settings.read().setupCompleted }
}

/** Order is not meaning: the selection is a set of agents. */
const hasSelectionChanged = (before: readonly AgentId[], after: readonly AgentId[]): boolean =>
  before.length !== after.length || after.some((agentId) => !before.includes(agentId))

/** A pass's observations name exactly the agents it read, so they say what it covered. */
const scanCoversSelection = (scan: ScanResult, selection: readonly AgentId[]): boolean => {
  const covered = new Set(scan.agents.map((agent) => agent.agentId))
  return covered.size === selection.length && selection.every((agentId) => covered.has(agentId))
}
