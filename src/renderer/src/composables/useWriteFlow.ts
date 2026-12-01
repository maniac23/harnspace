import { computed, inject, provide, ref, watch, type InjectionKey } from 'vue'

import type { AgentId } from '../../../shared/agents'
import type { IpcErrorCode } from '../../../shared/ipc/envelope'
import type { InstallationRef } from '../../../shared/ipc/state'
import type { ConflictCode, WritePlan, WriteStep } from '../../../shared/write'
import {
  executeWrite,
  previewInstall as requestInstallPreview,
  previewRemove as requestRemovePreview,
  previewRestore as requestRestorePreview,
  revealInFinder,
} from '../bridge/client'
import { committedScanState } from '../derive/committed-scan'
import { deriveInstallTargets } from '../derive/install'
import { useAppStateStore } from '../stores/app-state'

/**
 * The write flow from a row to a committed (or failed) write: preview, show the
 * plan, execute it once, and close on the state push that proves the scan saw
 * the result. Install and remove share it because `skills-ux.md` gives them one
 * handshake, one sheet and one outcome; only the preview's facts and its
 * journal steps differ.
 *
 * The renderer never holds a path it chose and never re-sends a plan; it holds
 * the `planId` main returned (`docs/architecture/ipc.md`).
 */

export type WriteRequest =
  | { readonly operation: 'install'; readonly agentId: AgentId; readonly from?: InstallationRef }
  | { readonly operation: 'remove'; readonly installation: InstallationRef }
  | { readonly operation: 'restore'; readonly backupId: string }

export type WriteSheetState = { readonly request: WriteRequest } & (
  | {
      readonly kind: 'preview'
      readonly planId: string
      readonly plan: WritePlan
    }
  | {
      readonly kind: 'running'
      readonly planId: string
      readonly plan: WritePlan
      /** The last successful scan generation when the write started. */
      readonly scanGeneration: number
    }
  | {
      readonly kind: 'committed'
      readonly plan: WritePlan
      /** Only a later successful scan that confirms the plan closes the sheet. */
      readonly scanGeneration: number
      /** Backups retention pruned after this write (`write-path.md`). */
      readonly pruned: number
    }
  | {
      readonly kind: 'failed'
      readonly plan: WritePlan
      readonly step: WriteStep
      readonly backupId?: string
    }
  | {
      readonly kind: 'expired'
      readonly plan?: WritePlan
    }
  | {
      readonly kind: 'refused'
      readonly code: IpcErrorCode
    }
)

const installRequest = (agentId: AgentId, from?: InstallationRef): WriteRequest =>
  from === undefined ? { operation: 'install', agentId } : { operation: 'install', agentId, from }

const removeRequest = (installation: InstallationRef): WriteRequest => ({ operation: 'remove', installation })

const restoreRequest = (backupId: string): WriteRequest => ({ operation: 'restore', backupId })

export const useWriteFlow = () => {
  const store = useAppStateStore()
  const sheet = ref<WriteSheetState | null>(null)

  const targets = computed(() => {
    const selected = new Set(store.state?.settings.agentSelection ?? [])
    return deriveInstallTargets(store.state?.adapters ?? [], store.state?.availability ?? []).filter((target) =>
      selected.has(target.agentId),
    )
  })
  const isInstallEnabled = computed(() => targets.value.some((target) => target.isAvailable))
  const isOpen = computed(() => sheet.value !== null)
  const isRunning = computed(() => sheet.value?.kind === 'running')

  /** Main resolves an Installation's tree itself; the request carries no path. */
  const open = async (request: WriteRequest): Promise<void> => {
    const reply =
      request.operation === 'install'
        ? await requestInstallPreview(
            request.from === undefined
              ? { agentId: request.agentId }
              : { agentId: request.agentId, from: request.from },
          )
        : request.operation === 'remove'
          ? await requestRemovePreview(request.installation)
          : await requestRestorePreview(request.backupId)

    if (!reply.ok) {
      sheet.value = { kind: 'refused', request, code: reply.error.code }
      return
    }
    if (reply.data.kind === 'cancelled') {
      sheet.value = null
      return
    }

    sheet.value = {
      kind: 'preview',
      request,
      planId: reply.data.planId,
      plan: reply.data.plan,
    }
  }

  const previewInstall = (agentId: AgentId, from?: InstallationRef): Promise<void> =>
    open(installRequest(agentId, from))

  const previewRemove = (installation: InstallationRef): Promise<void> => open(removeRequest(installation))

  const previewRestore = (backupId: string): Promise<void> => open(restoreRequest(backupId))

  const execute = async (): Promise<void> => {
    const current = sheet.value
    if (current?.kind !== 'preview' || current.plan.conflicts.length > 0) return

    const scanGeneration = store.state?.scan?.generation ?? 0
    sheet.value = {
      kind: 'running',
      request: current.request,
      planId: current.planId,
      plan: current.plan,
      scanGeneration,
    }

    const reply = await executeWrite(current.planId)
    if (!reply.ok) {
      if (reply.error.code === 'plan-stale') {
        sheet.value = { kind: 'expired', request: current.request, plan: current.plan }
      } else {
        sheet.value = { kind: 'refused', request: current.request, code: reply.error.code }
      }
      return
    }

    if (reply.data.status === 'committed') {
      sheet.value = {
        kind: 'committed',
        request: current.request,
        plan: current.plan,
        scanGeneration,
        pruned: reply.data.pruned,
      }
      // The follow-up scan's push normally arrives before this reply; if it
      // did, the next scan has already landed and the sheet closes now.
      closeIfScanLanded()
      return
    }

    sheet.value = {
      kind: 'failed',
      request: current.request,
      plan: current.plan,
      step: reply.data.step,
      ...(reply.data.backupId === undefined ? {} : { backupId: reply.data.backupId }),
    }
  }

  const closeIfScanLanded = (): void => {
    const current = sheet.value
    if (current?.kind !== 'committed') return
    if (committedScanState(current.plan, current.scanGeneration, store.state).kind === 'confirmed') {
      sheet.value = null
    }
  }

  /**
   * A committed write closes on a newer *successful* scan that confirms it,
   * never on a timer and never on a failure push (`skills-ux.md`).
   */
  watch(
    () => store.state?.lastScanOutcome,
    () => closeIfScanLanded(),
  )

  /** `Done` is the way out when the scan that follows the write never lands. */
  const close = (): void => {
    if (isRunning.value) return
    sheet.value = null
  }

  /**
   * `Preview again` costs the folder picker a second time for a path install;
   * for a remove, or a copy from an Installation, it asks nothing.
   */
  const previewAgain = async (): Promise<void> => {
    const current = sheet.value
    if (current === null) return
    await open(current.request)
  }

  /** A conflict on the source side belongs to the Installation a copy came from. */
  const isSourceConflict = (code: ConflictCode): boolean =>
    code === 'source-absent' ||
    code === 'source-not-directory' ||
    code === 'source-invalid' ||
    code === 'source-unreadable' ||
    code === 'escaping-symlink'

  /**
   * A blocked plan offers Reveal. A copy that could not read its Installation
   * reveals that Installation. A remove reveals the row it named unless the row
   * itself is gone, in which case the folder is the only thing left to show.
   */
  const revealSource = (): void => {
    const current = sheet.value
    if (current === null || !('plan' in current) || current.plan === undefined) return

    if (current.request.operation === 'restore' && current.plan.backupId !== undefined) {
      void revealInFinder({ kind: 'backup', backupId: current.plan.backupId })
      return
    }

    if (
      current.request.operation === 'install' &&
      current.request.from !== undefined &&
      current.plan.conflicts.some((conflict) => isSourceConflict(conflict.code))
    ) {
      void revealInFinder({ kind: 'installation', ...current.request.from })
      return
    }

    if (
      current.request.operation === 'remove' &&
      !current.plan.conflicts.some((conflict) => conflict.code === 'target-absent')
    ) {
      void revealInFinder({ kind: 'installation', ...current.request.installation })
      return
    }

    void revealInFinder({
      kind: 'source',
      agentId: current.plan.agentId,
      sourceId: current.plan.sourceId,
    })
  }

  const revealBackup = (backupId: string): void => {
    void revealInFinder({ kind: 'backup', backupId })
  }

  return {
    sheet,
    targets,
    isInstallEnabled,
    isOpen,
    previewInstall,
    previewRemove,
    previewRestore,
    execute,
    previewAgain,
    close,
    revealSource,
    revealBackup,
  }
}

export type WriteFlow = ReturnType<typeof useWriteFlow>

const WRITE_FLOW: InjectionKey<WriteFlow> = Symbol('write-flow')

/** The shell owns one flow; the palette, a toolbar and a row menu all start it. */
export const provideWriteFlow = (): WriteFlow => {
  const flow = useWriteFlow()
  provide(WRITE_FLOW, flow)
  return flow
}

export const useProvidedWriteFlow = (): WriteFlow => {
  const flow = inject(WRITE_FLOW)
  if (flow === undefined) throw new Error('the write flow is provided by the shell')
  return flow
}
