import type { Bridge } from '../shared/ipc/bridge'
import type { Result } from '../shared/ipc/envelope'
import { IPC_CHANNELS } from '../shared/ipc/names'
import type { AppState, SettingsPatch } from '../shared/ipc/state'

/**
 * The transport is `ipcRenderer`, injected so the surface and the fan-out can
 * be tested without Electron. Generics keep the bridge typed without casting:
 * `ipcRenderer.invoke` is the untyped end of the same wire.
 */
export interface BridgeTransport {
  invoke(channel: string, request?: unknown): Promise<Result<unknown>>
  on(channel: string, listener: (payload: AppState) => void): void
}

/**
 * The one subscription is registered here, at bridge creation — which is
 * preload module scope — so a component never owns an IPC listener. The
 * preload wraps and forwards; it does not validate, derive, cache or retry.
 */
export const createBridge = (transport: BridgeTransport): Bridge => {
  const stateListeners = new Set<(state: AppState) => void>()

  transport.on(IPC_CHANNELS.stateChanged, (state) => {
    for (const listener of stateListeners) listener(state)
  })

  return Object.freeze({
    app: Object.freeze({
      // The wire's payload types are the registry's; the transport cannot know
      // them, so the two casts live here rather than at every call site.
      state: (): Promise<Result<AppState>> => transport.invoke(IPC_CHANNELS.appState) as Promise<Result<AppState>>,
    }),
    settings: Object.freeze({
      set: (patch: SettingsPatch): Promise<Result<null>> =>
        transport.invoke(IPC_CHANNELS.settingsSet, patch) as Promise<Result<null>>,
    }),
    onStateChanged: (listener: (state: AppState) => void): (() => void) => {
      stateListeners.add(listener)
      return () => {
        stateListeners.delete(listener)
      }
    },
  })
}
