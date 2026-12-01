import type { Bridge } from '../shared/ipc/bridge'
import type { Result } from '../shared/ipc/envelope'
import type { ScanProgress } from '../shared/ipc/events'
import { eventChannels, invokeChannels, reportChannels } from '../shared/ipc/names'
import type { AppState } from '../shared/ipc/state'
import type { WriteProgress } from '../shared/write'

/**
 * The transport is `ipcRenderer`, injected so the surface and the fan-out can
 * be tested without Electron. `ipcRenderer.invoke` is the untyped end of the
 * wire: it cannot know the request or reply types the registry promises.
 * `send` is the fire-and-forget direction: no reply, no envelope.
 */
export interface BridgeTransport {
  invoke(channel: string, request?: unknown): Promise<Result<unknown>>
  send(channel: string, payload: unknown): void
  on(channel: string, listener: (payload: unknown) => void): void
}

type Member = (request?: unknown) => Promise<Result<unknown>>
type ReportMember = (payload: unknown) => void
type GroupMember = Member | ReportMember
type Unsubscribe = () => void

/** `'settings:set'` splits into its group and its verb; `domain:verb` is the naming rule. */
const splitChannel = (channel: string): readonly [group: string, method: string] => {
  const separator = channel.indexOf(':')
  return [channel.slice(0, separator), channel.slice(separator + 1)]
}

/**
 * One subscription per event channel, registered here at bridge creation —
 * which is preload module scope — so a component never owns an IPC listener.
 * The preload wraps and forwards; it does not validate, cache or retry.
 */
const fanOut = <T>(transport: BridgeTransport, channel: string) => {
  const listeners = new Set<(payload: T) => void>()

  transport.on(channel, (payload) => {
    for (const listener of listeners) listener(payload as T)
  })

  return (listener: (payload: T) => void): Unsubscribe => {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  }
}

/**
 * The groups and methods are built by walking `invokeChannels`, so a channel
 * cannot be listed and then forgotten here. The object's shape is the table's.
 */
export const createBridge = (transport: BridgeTransport): Bridge => {
  const subscribeToState = fanOut<AppState>(transport, eventChannels['app:state-changed'])
  const subscribeToScanProgress = fanOut<ScanProgress>(transport, eventChannels['scan:progress'])
  const subscribeToWriteProgress = fanOut<WriteProgress>(transport, eventChannels['writes:progress'])

  const groups = new Map<string, Record<string, GroupMember>>()
  const members: readonly (readonly [string, GroupMember])[] = [
    ...invokeChannels.map((channel): readonly [string, GroupMember] => [
      channel,
      (request?: unknown) => transport.invoke(channel, request),
    ]),
    // The report direction has no reply, so its member forwards and returns
    // nothing. It joins the same walk as the invoke channels: a listed channel
    // cannot be forgotten here.
    ...reportChannels.map((channel): readonly [string, GroupMember] => [
      channel,
      (payload?: unknown) => transport.send(channel, payload),
    ]),
  ]

  for (const [channel, member] of members) {
    const [group, method] = splitChannel(channel)
    const groupMembers = groups.get(group) ?? {}
    groupMembers[method] = member
    groups.set(group, groupMembers)
  }

  const frozenGroups = Object.fromEntries([...groups].map(([group, members]) => [group, Object.freeze(members)]))

  // The loop names methods the compiler cannot follow, so the derivation's
  // promise becomes a fact at this one assertion. `bridge-surface.test.ts`
  // walks every listed channel to its member, then walks the built object back
  // to the table; `bridge-type.test.ts` proves the derived type.
  return Object.freeze({
    ...frozenGroups,
    onStateChanged: subscribeToState,
    onScanProgress: subscribeToScanProgress,
    onWriteProgress: subscribeToWriteProgress,
  }) as unknown as Bridge
}
