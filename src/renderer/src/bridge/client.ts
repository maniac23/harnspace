import type { ZodType } from 'zod'

import type { Bridge } from '../../../shared/ipc/bridge'
import { channelContracts } from '../../../shared/ipc/channels'
import type { Result } from '../../../shared/ipc/envelope'
import type { InvokeChannel } from '../../../shared/ipc/names'
import type { AppState, InstallationRef, RevealTarget, SettingsPatch } from '../../../shared/ipc/state'
import type { PreviewInstallInput, PreviewOutcome, WriteOutcome } from '../../../shared/write'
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

/** The derived index goes; managed records, backups and settings stay (`data.md`, Reset). */
export const resetIndex = (): Promise<Result<null>> =>
  invoke('app:resetIndex', channelContracts['app:resetIndex'].success, (bridge) => bridge.app.resetIndex())

/** Main composes the snapshot and writes the clipboard; the renderer never holds its text. */
export const copyDiagnostics = (): Promise<Result<null>> =>
  invoke('diagnostics:copySnapshot', channelContracts['diagnostics:copySnapshot'].success, (bridge) =>
    bridge.diagnostics.copySnapshot(),
  )

export const startScan = (): Promise<Result<null>> =>
  invoke('scan:start', channelContracts['scan:start'].success, (bridge) => bridge.scan.start())

export const cancelScan = (): Promise<Result<null>> =>
  invoke('scan:cancel', channelContracts['scan:cancel'].success, (bridge) => bridge.scan.cancel())

export const writeSettings = (patch: SettingsPatch): Promise<Result<null>> =>
  invoke('settings:set', channelContracts['settings:set'].success, (bridge) => bridge.settings.set(patch))

/** An identity, never a path: main resolves it and reports `not-found` if stale. */
export const revealInFinder = (target: RevealTarget): Promise<Result<null>> =>
  invoke('system:reveal', channelContracts['system:reveal'].success, (bridge) => bridge.system.reveal(target))

/**
 * The directory picker runs inside main, so the request is an agent and an
 * optional Installation to copy from — never a path (`ipc.md`).
 */
export const previewInstall = (input: PreviewInstallInput): Promise<Result<PreviewOutcome>> =>
  invoke('writes:previewInstall', channelContracts['writes:previewInstall'].success, (bridge) =>
    bridge.writes.previewInstall(input),
  )

/** The row is named, never its path: main resolves the tree and its readers. */
export const previewRemove = (input: InstallationRef): Promise<Result<PreviewOutcome>> =>
  invoke('writes:previewRemove', channelContracts['writes:previewRemove'].success, (bridge) =>
    bridge.writes.previewRemove(input),
  )

/** A backup is named by id; main verifies it and plans against its Installation. */
export const previewRestore = (backupId: string): Promise<Result<PreviewOutcome>> =>
  invoke('writes:previewRestore', channelContracts['writes:previewRestore'].success, (bridge) =>
    bridge.writes.previewRestore({ backupId }),
  )

/** Permanent and confirmed in the renderer; main removes the backup's directory. */
export const deleteBackup = (backupId: string): Promise<Result<null>> =>
  invoke('backups:delete', channelContracts['backups:delete'].success, (bridge) => bridge.backups.delete({ backupId }))

/** The plan id is consumed by main before it touches disk; a replay is `plan-stale`. */
export const executeWrite = (planId: string): Promise<Result<WriteOutcome>> =>
  invoke('writes:execute', channelContracts['writes:execute'].success, (bridge) => bridge.writes.execute({ planId }))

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

/** One event per journal state; the store keeps it only while its plan is known. */
export const subscribeToWriteProgress = (listener: (progress: unknown) => void): (() => void) => {
  const bridge = bridgeOf()
  if (bridge === undefined) return () => {}
  return bridge.onWriteProgress(listener)
}
