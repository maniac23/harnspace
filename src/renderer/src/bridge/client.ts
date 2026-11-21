import type { ZodType } from 'zod'

import type { Bridge } from '../../../shared/ipc/bridge'
import { channelContracts } from '../../../shared/ipc/channels'
import type { Result } from '../../../shared/ipc/envelope'
import type { InvokeChannel } from '../../../shared/ipc/names'
import type { AppState, RevealTarget, SettingsPatch } from '../../../shared/ipc/state'
import type { McpCopyRequest } from '../../../shared/mcp'
import { issuesOf, reportBridgeFailure, reportContractViolation } from '../diagnostics/report'

const bridgeOf = (): Bridge | undefined => (globalThis as { agentHub?: Bridge }).agentHub

/**
 * One path for every call: invoke, never reject, parse the response through the
 * registry's own success schema before it can reach the store. A rejection is a
 * wiring fault, so it reads as `internal`; a reply that does not parse is
 * `contract-violation` and mutates nothing.
 */
const invoke = async <T>(
  channel: InvokeChannel,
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
  invoke('app:state', channelContracts['app:state'].success, (bridge) => bridge.app.state())

export const completeSetup = (): Promise<Result<null>> =>
  invoke('app:completeSetup', channelContracts['app:completeSetup'].success, (bridge) => bridge.app.completeSetup())

export const startScan = (): Promise<Result<null>> =>
  invoke('scan:start', channelContracts['scan:start'].success, (bridge) => bridge.scan.start())

export const cancelScan = (): Promise<Result<null>> =>
  invoke('scan:cancel', channelContracts['scan:cancel'].success, (bridge) => bridge.scan.cancel())

export const writeSettings = (patch: SettingsPatch): Promise<Result<null>> =>
  invoke('settings:set', channelContracts['settings:set'].success, (bridge) => bridge.settings.set(patch))

/** An identity, never a path: main resolves it and reports `not-found` if stale. */
export const revealInFinder = (target: RevealTarget): Promise<Result<null>> =>
  invoke('system:reveal', channelContracts['system:reveal'].success, (bridge) => bridge.system.reveal(target))

/** Main composes the masked one-entry map; the renderer never holds the text. */
export const copyMcpJson = (input: McpCopyRequest): Promise<Result<null>> =>
  invoke('mcp:copyJson', channelContracts['mcp:copyJson'].success, (bridge) => bridge.mcp.copyJson(input))

/** Registered once, at the store's start; a push is parsed by the store, not here. */
export const subscribeToState = (listener: (state: unknown) => void): (() => void) => {
  const bridge = bridgeOf()
  if (bridge === undefined) return () => {}
  return bridge.onStateChanged(listener)
}

/** Advisory progress: the store parses it and a state push ends the display. */
export const subscribeToScanProgress = (listener: (progress: unknown) => void): (() => void) => {
  const bridge = bridgeOf()
  if (bridge === undefined) return () => {}
  return bridge.onScanProgress(listener)
}
