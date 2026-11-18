import { contextBridge, ipcRenderer } from 'electron'

import type { Bridge } from '../shared/ipc/bridge'
import { IPC_CHANNELS } from '../shared/ipc/names'
import type { AppState, SettingsPatch } from '../shared/ipc/state'
import type { Result } from '../shared/ipc/envelope'

const stateListeners = new Set<(state: AppState) => void>()

ipcRenderer.on(IPC_CHANNELS.stateChanged, (_event, state: AppState) => {
  for (const listener of stateListeners) listener(state)
})

const bridge: Bridge = Object.freeze({
  app: Object.freeze({
    state: (): Promise<Result<AppState>> => ipcRenderer.invoke(IPC_CHANNELS.appState),
  }),
  settings: Object.freeze({
    set: (patch: SettingsPatch): Promise<Result<null>> => ipcRenderer.invoke(IPC_CHANNELS.settingsSet, patch),
  }),
  onStateChanged: (listener: (state: AppState) => void): (() => void) => {
    stateListeners.add(listener)
    return () => {
      stateListeners.delete(listener)
    }
  },
})

contextBridge.exposeInMainWorld('agentHub', bridge)
