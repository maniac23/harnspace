import type { Bridge } from '../shared/ipc/bridge'
import type { Result } from '../shared/ipc/envelope'
import { eventChannels, invokeChannels } from '../shared/ipc/names'
import type { AppState } from '../shared/ipc/state'

/**
 * The transport is `ipcRenderer`, injected so the surface and the fan-out can
 * be tested without Electron. `ipcRenderer.invoke` is the untyped end of the
 * wire: it cannot know the request or reply types the registry promises.
 */
export interface BridgeTransport {
  invoke(channel: string, request?: unknown): Promise<Result<unknown>>
  on(channel: string, listener: (payload: AppState) => void): void
}

type Member = (request?: unknown) => Promise<Result<unknown>>

/** `'settings:set'` splits into its group and its verb; `domain:verb` is the naming rule. */
const splitChannel = (channel: string): readonly [group: string, method: string] => {
  const separator = channel.indexOf(':')
  return [channel.slice(0, separator), channel.slice(separator + 1)]
}

/**
 * The one subscription is registered here, at bridge creation — which is
 * preload module scope — so a component never owns an IPC listener. The
 * preload wraps and forwards; it does not validate, cache or retry.
 *
 * The groups and methods are built by walking `invokeChannels`, so a channel
 * cannot be listed and then forgotten here. The object's shape is the table's.
 */
export const createBridge = (transport: BridgeTransport): Bridge => {
  const stateListeners = new Set<(state: AppState) => void>()

  transport.on(eventChannels['app:state-changed'], (state) => {
    for (const listener of stateListeners) listener(state)
  })

  const groups = new Map<string, Record<string, Member>>()
  for (const channel of invokeChannels) {
    const [group, method] = splitChannel(channel)
    const members = groups.get(group) ?? {}
    members[method] = (request?: unknown) => transport.invoke(channel, request)
    groups.set(group, members)
  }

  const frozenGroups = Object.fromEntries([...groups].map(([group, members]) => [group, Object.freeze(members)]))

  // The loop names methods the compiler cannot follow, so the derivation's
  // promise becomes a fact at this one assertion. `bridge-surface.test.ts`
  // walks every listed channel to its member, then walks the built object back
  // to the table; `bridge-type.test.ts` proves the derived type.
  return Object.freeze({
    ...frozenGroups,
    onStateChanged: (listener: (state: AppState) => void): (() => void) => {
      stateListeners.add(listener)
      return () => {
        stateListeners.delete(listener)
      }
    },
  }) as unknown as Bridge
}
