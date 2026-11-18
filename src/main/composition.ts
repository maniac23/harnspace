import type { Database } from 'better-sqlite3'

import { IPC_CHANNELS } from '../shared/ipc/names'
import type { AppState } from '../shared/ipc/state'
import type { LogSink } from './diagnostics/log'
import { createInvoker, type ChannelHandlers, type Invoker } from './ipc/registry'
import { createSettingsStore } from './settings/store'
import { createAppStateSource } from './state/app-state'

export interface CompositionOptions {
  readonly db: Database
  readonly log: LogSink
  readonly appVersion: string
  readonly push: (state: AppState) => void
}

/**
 * Everything a running app exposes once the index is open: the settings store,
 * the state it composes, and the one invoker every channel crosses. The launch
 * keeps the Electron-facing sequence; this keeps the wiring a request crosses,
 * so the launch and a test enter the same interface instead of two copies of
 * it. It returns only the invoker — the state source is read by these handlers.
 */
export const createComposition = (options: CompositionOptions): Invoker => {
  const settings = createSettingsStore({ db: options.db, log: options.log })
  const state = createAppStateSource({ settings, appVersion: options.appVersion })

  const handlers: ChannelHandlers = {
    [IPC_CHANNELS.appState]: () => state.current(),
    [IPC_CHANNELS.settingsSet]: (patch) => {
      options.push(state.applySettingsPatch(patch))
      return null
    },
  }

  return createInvoker({ handlers, log: options.log })
}
