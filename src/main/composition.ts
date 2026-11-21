import type { Database } from 'better-sqlite3'

import type { AppState } from '../shared/ipc/state'
import { adapters } from './adapters/registry'
import { clearIndex, readIndex } from './db/importer'
import type { LogSink } from './diagnostics/log'
import { IpcRefusal } from './ipc/refusal'
import { createInvoker, type ChannelHandlers, type Invoker } from './ipc/registry'
import type { HomeRoot } from './paths'
import { resolveRevealPath } from './reveal'
import { runScan } from './scan/run'
import { createSettingsStore } from './settings/store'
import { createAppStateSource } from './state/app-state'

export interface CompositionOptions {
  readonly db: Database
  readonly log: LogSink
  readonly appVersion: string
  /** The injected agent tree; the launch scan resolves every source inside it. */
  readonly home: HomeRoot
  /** `shell.showItemInFolder` in the app, a spy in a test. */
  readonly reveal: (path: string) => void
  readonly push: (state: AppState) => void
  /** Injected so a fixture's scan timestamps are deterministic. */
  readonly now?: () => Date
}

/**
 * Everything a running app exposes once the index is open: the launch scan, the
 * settings store, the state it composes, and the one invoker every channel
 * crosses. The launch keeps the Electron-facing sequence; this keeps the wiring
 * a request crosses, so the launch and a test enter the same interface instead
 * of two copies of it. It returns only the invoker — the state source is read by
 * these handlers.
 *
 * The launch scan runs here, before the first state is composed, because
 * `discovery.md` starts a scan at launch and the first paint must already carry
 * its rows. A window does not exist yet, so it pushes nothing; `app:state` is
 * the read that delivers it.
 */
export const createComposition = (options: CompositionOptions): Invoker => {
  const settings = createSettingsStore({ db: options.db, log: options.log })
  const scanNow = () =>
    runScan({
      db: options.db,
      home: options.home,
      selection: settings.read().settings.agentSelection,
      now: options.now,
    })

  const launch = scanNow()

  const state = createAppStateSource({
    settings,
    appVersion: options.appVersion,
    adapters: adapters.map((adapter) => adapter.descriptor),
    readScan: () => readIndex(options.db),
    initialRevision: launch.imported ? 1 : 0,
  })

  const handlers: ChannelHandlers = {
    'app:state': () => state.current(),
    'app:resetIndex': () => {
      // Derived data only: the baseline, journal, settings and backups are what
      // make statuses survive the rebuild (`data.md`).
      clearIndex(options.db)
      scanNow()
      options.push(state.markChanged())
      return null
    },
    'settings:set': (patch) => {
      options.push(state.applySettingsPatch(patch))
      return null
    },
    'system:reveal': (target) => {
      const path = resolveRevealPath(target, { home: options.home, scan: () => readIndex(options.db) })
      if (path === null) throw new IpcRefusal('not-found')
      options.reveal(path)
      return null
    },
  }

  return createInvoker({ handlers, log: options.log })
}
