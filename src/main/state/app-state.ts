import { z } from 'zod'

import type { AdapterDescriptor } from '../../shared/adapters/types'
import type { BackupSummary } from '../../shared/backups'
import type { RecoverySummary } from '../../shared/journal'
import {
  AppStateSchema,
  type AgentAvailability,
  type AppState,
  type LastScanOutcome,
  type SettingsPatch,
} from '../../shared/ipc/state'
import type { ScanResult } from '../../shared/scan'
import { issuePaths } from '../issue-paths'
import type { SettingsStore } from '../settings/store'

export interface AppStateSource {
  current(): AppState
  applySettingsPatch(patch: SettingsPatch): AppState
  /**
   * Main changed durable state outside the settings store — an import, an
   * index reset, a failed pass — so the next whole state is one revision newer.
   * The caller pushes the result; composing never pushes.
   */
  markChanged(): AppState
}

export interface AppStateSourceOptions {
  readonly settings: SettingsStore
  readonly appVersion: string
  /** The registry, so a source can be named before it has produced a row. */
  readonly adapters: readonly AdapterDescriptor[]
  /** Live root-directory facts, read at every composition rather than remembered. */
  readonly readAvailability: () => readonly AgentAvailability[]
  /** The imported index; null before the first import. */
  readonly readScan: () => ScanResult | null
  /** The last pass, including a failure whose generation never reached the index. */
  readonly readScanOutcome: () => LastScanOutcome | null
  /** The backups on disk, newest first, read whole because there are at most twenty. */
  readonly readBackups: () => readonly BackupSummary[]
  /** How many backups this launch pruned, so a screen can still say it after the sheet closes. */
  readonly readBackupsPruned: () => number
  /** What this launch's journal reconciliation did; fixed for the launch. */
  readonly readRecoveries: () => readonly RecoverySummary[]
}

/**
 * A state main built and will not hand out. Main-local: it never crosses the
 * bridge, so it is not part of the shared contract. It carries the issue paths
 * in the format the log speaks (`invalid-request` names them the same way), and
 * the invoker's catch recognises it as `state-invalid`.
 */
export class StateCompositionError extends Error {
  readonly issues: readonly string[]

  constructor(error: z.ZodError) {
    const issues = issuePaths(error)
    super(`the composed app state failed its schema: ${issues.join(', ')}`, { cause: error })
    this.name = StateCompositionError.name
    this.issues = issues
  }
}

/**
 * `revision` is main's counter and lives here rather than in the store: every
 * mutation of the state — an import, a write, a settings change, a backup
 * deletion — bumps it, and the renderer applies a push only when it is greater.
 * It does not survive a launch, because the renderer holds nothing across one.
 *
 * The fields are written one at a time, so a field the settings store starts
 * returning cannot be spread in, and the result is parsed before it is
 * returned: a value the types cannot see stops here, not at the renderer.
 */
export const createAppStateSource = (options: AppStateSourceOptions): AppStateSource => {
  let revision = 0

  const compose = (): AppState => {
    const stored = options.settings.read()

    const composed: AppState = {
      revision,
      appVersion: options.appVersion,
      setupCompleted: stored.setupCompleted,
      settings: stored.settings,
      availability: options.readAvailability(),
      adapters: options.adapters,
      scan: options.readScan(),
      lastScanOutcome: options.readScanOutcome(),
      backups: options.readBackups(),
      backupsPruned: options.readBackupsPruned(),
      recoveries: options.readRecoveries(),
    }

    const parsed = AppStateSchema.safeParse(composed)
    if (!parsed.success) throw new StateCompositionError(parsed.error)
    return parsed.data
  }

  return {
    current: compose,
    applySettingsPatch: (patch) => {
      options.settings.patch(patch)
      revision += 1
      return compose()
    },
    markChanged: () => {
      revision += 1
      return compose()
    },
  }
}
