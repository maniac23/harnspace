import { computed, inject, provide, ref, watch, type InjectionKey } from 'vue'

import type { AgentId } from '../../../shared/agents'
import type { IpcErrorCode } from '../../../shared/ipc/envelope'
import type { InstallationRef } from '../../../shared/ipc/state'
import type { WritePlan, WriteStep } from '../../../shared/write'
import {
  executeWrite,
  previewInstall as requestInstallPreview,
  previewRemove as requestRemovePreview,
  previewRestore as requestRestorePreview,
} from '../bridge/client'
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
      /** The revision when the write started; the first push above it closes the sheet. */
      readonly revision: number
    }
  | {
      readonly kind: 'committed'
      readonly plan: WritePlan
      readonly revision: number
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

  const targets = computed(() => deriveInstallTargets(store.state?.adapters ?? [], store.state?.scan ?? null))
  const canInstall = computed(() => targets.value.some((target) => target.isAvailable))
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

    const revision = store.state?.revision ?? 0
    sheet.value = {
      kind: 'running',
      request: current.request,
      planId: current.planId,
      plan: current.plan,
      revision,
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
        revision,
        pruned: reply.data.pruned,
      }
      // The follow-up scan's push normally arrives before this reply; if it
      // did, the next push has already happened and the sheet closes now.
      closeIfPushLanded()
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

  const closeIfPushLanded = (): void => {
    const current = sheet.value
    if (current?.kind !== 'committed') return
    if ((store.state?.revision ?? 0) > current.revision) sheet.value = null
  }

  /** A committed write closes on the next push, never on a timer. */
  watch(
    () => store.state?.revision,
    () => closeIfPushLanded(),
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

  return {
    sheet,
    targets,
    canInstall,
    isOpen,
    previewInstall,
    previewRemove,
    previewRestore,
    execute,
    previewAgain,
    close,
  }
}

export type WriteFlow = ReturnType<typeof useWriteFlow>

const WRITE_FLOW: InjectionKey<WriteFlow> = Symbol('write-flow')

/** The Skills section owns one flow; the toolbar and a row menu both start it. */
export const provideWriteFlow = (): WriteFlow => {
  const flow = useWriteFlow()
  provide(WRITE_FLOW, flow)
  return flow
}

export const useProvidedWriteFlow = (): WriteFlow => {
  const flow = inject(WRITE_FLOW)
  if (flow === undefined) throw new Error('the write flow is provided by the Skills section')
  return flow
}
