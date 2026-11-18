import type { ZodType } from 'zod'

import type { Bridge } from '../../../shared/ipc/bridge'
import { channelContracts, type Channel } from '../../../shared/ipc/channels'
import type { Result } from '../../../shared/ipc/envelope'
import { IPC_CHANNELS } from '../../../shared/ipc/names'
import type { AppState, SettingsPatch } from '../../../shared/ipc/state'
import { issuesOf, reportBridgeFailure, reportContractViolation } from '../diagnostics/report'

const bridgeOf = (): Bridge | undefined => (globalThis as { agentHub?: Bridge }).agentHub

/**
 * One path for every call: invoke, never reject, parse the response through the
 * registry's own success schema before it can reach the store. A rejection is a
 * wiring fault, so it reads as `internal`; a reply that does not parse is
 * `contract-violation` and mutates nothing.
 */
const invoke = async <T>(
  channel: Channel,
  success: ZodType<T>,
  call: (bridge: Bridge) => Promise<Result<unknown>>,
): Promise<Result<T>> => {
  const bridge = bridgeOf()
  if (bridge === undefined) {
    reportBridgeFailure(channel, 'the bridge is not exposed')
    return { ok: false, error: { code: 'internal' } }
  }

  let result: Result<unknown>
  try {
    result = await call(bridge)
  } catch (error) {
    reportBridgeFailure(channel, error instanceof Error ? error.message : 'unknown')
    return { ok: false, error: { code: 'internal' } }
  }

  if (!result.ok) return result

  const parsed = success.safeParse(result.data)
  if (!parsed.success) {
    reportContractViolation(channel, issuesOf(parsed.error))
    return { ok: false, error: { code: 'contract-violation' } }
  }

  return { ok: true, data: parsed.data }
}

export const readAppState = (): Promise<Result<AppState>> =>
  invoke(IPC_CHANNELS.appState, channelContracts[IPC_CHANNELS.appState].success, (bridge) => bridge.app.state())

export const writeSettings = (patch: SettingsPatch): Promise<Result<null>> =>
  invoke(IPC_CHANNELS.settingsSet, channelContracts[IPC_CHANNELS.settingsSet].success, (bridge) =>
    bridge.settings.set(patch),
  )

/** Registered once, at the store's start; a push is parsed by the store, not here. */
export const subscribeToState = (listener: (state: unknown) => void): (() => void) => {
  const bridge = bridgeOf()
  if (bridge === undefined) return () => {}
  return bridge.onStateChanged(listener)
}
