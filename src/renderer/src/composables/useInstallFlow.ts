import { computed, inject, provide, ref, watch, type InjectionKey } from 'vue'

import type { AgentId } from '../../../shared/agents'
import type { IpcErrorCode } from '../../../shared/ipc/envelope'
import type { InstallationRef } from '../../../shared/ipc/state'
import type { WritePlan, WriteStep } from '../../../shared/write'
import { executeWrite, previewInstall } from '../bridge/client'
import { deriveInstallTargets } from '../derive/install'
import { useAppStateStore } from '../stores/app-state'

/**
 * The install flow from `Install skill…` to a Managed row: choose an agent,
 * let main pick the folder and build the plan, show it, execute it once, and
 * close on the state push that proves the scan saw the result.
 *
 * The variant that starts from an existing Installation (`Install to another
 * agent…`) names that Installation instead of a folder, and previewing again
 * after a stale plan costs nothing because main copies from the same row.
 *
 * The renderer never holds a path it chose and never re-sends a plan; it holds
 * the `planId` main returned (`docs/architecture/ipc.md`).
 */

interface SheetRequest {
  readonly agentId: AgentId
  /** Present when the copy begins from an Installation rather than a folder. */
  readonly from?: InstallationRef
}

export type InstallSheet = SheetRequest &
  (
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

const requestOf = (agentId: AgentId, from?: InstallationRef): SheetRequest =>
  from === undefined ? { agentId } : { agentId, from }

export const useInstallFlow = () => {
  const store = useAppStateStore()
  const sheet = ref<InstallSheet | null>(null)

  const targets = computed(() => deriveInstallTargets(store.state?.adapters ?? [], store.state?.scan ?? null))
  const canInstall = computed(() => targets.value.some((target) => target.isAvailable))
  const isOpen = computed(() => sheet.value !== null)
  const isRunning = computed(() => sheet.value?.kind === 'running')

  const preview = async (agentId: AgentId, from?: InstallationRef): Promise<void> => {
    const request = requestOf(agentId, from)
    const reply = await previewInstall(request)
    if (!reply.ok) {
      sheet.value = { kind: 'refused', ...request, code: reply.error.code }
      return
    }
    if (reply.data.kind === 'cancelled') {
      sheet.value = null
      return
    }

    sheet.value = {
      kind: 'preview',
      ...request,
      planId: reply.data.planId,
      plan: reply.data.plan,
    }
  }

  const execute = async (): Promise<void> => {
    const current = sheet.value
    if (current?.kind !== 'preview' || current.plan.conflicts.length > 0) return

    const revision = store.state?.revision ?? 0
    sheet.value = {
      kind: 'running',
      ...requestOf(current.agentId, current.from),
      planId: current.planId,
      plan: current.plan,
      revision,
    }

    const reply = await executeWrite(current.planId)
    if (!reply.ok) {
      if (reply.error.code === 'plan-stale') {
        sheet.value = { kind: 'expired', ...requestOf(current.agentId, current.from), plan: current.plan }
      } else {
        sheet.value = {
          kind: 'refused',
          ...requestOf(current.agentId, current.from),
          code: reply.error.code,
        }
      }
      return
    }

    if (reply.data.status === 'committed') {
      sheet.value = {
        kind: 'committed',
        ...requestOf(current.agentId, current.from),
        plan: current.plan,
        revision,
      }
      // The follow-up scan's push normally arrives before this reply; if it
      // did, the next push has already happened and the sheet closes now.
      closeIfPushLanded()
      return
    }

    sheet.value = {
      kind: 'failed',
      ...requestOf(current.agentId, current.from),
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
   * for a copy from an Installation it reuses the same row and asks nothing.
   */
  const previewAgain = async (): Promise<void> => {
    const current = sheet.value
    if (current === null) return
    await preview(current.agentId, current.from)
  }

  return {
    sheet,
    targets,
    canInstall,
    isOpen,
    preview,
    execute,
    previewAgain,
    close,
  }
}

export type InstallFlow = ReturnType<typeof useInstallFlow>

const INSTALL_FLOW: InjectionKey<InstallFlow> = Symbol('install-flow')

/** The Skills section owns one flow; the detail pane's row menu starts it too. */
export const provideInstallFlow = (): InstallFlow => {
  const flow = useInstallFlow()
  provide(INSTALL_FLOW, flow)
  return flow
}

export const useProvidedInstallFlow = (): InstallFlow => {
  const flow = inject(INSTALL_FLOW)
  if (flow === undefined) throw new Error('the install flow is provided by the Skills section')
  return flow
}
