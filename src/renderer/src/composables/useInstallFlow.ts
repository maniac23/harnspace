import { computed, ref, watch } from 'vue'

import type { AgentId } from '../../../shared/agents'
import type { IpcErrorCode } from '../../../shared/ipc/envelope'
import type { WritePlan, WriteStep } from '../../../shared/write'
import { executeWrite, previewInstall } from '../bridge/client'
import { deriveInstallTargets } from '../derive/install'
import { useAppStateStore } from '../stores/app-state'

/**
 * The install flow from `Install skill…` to a Managed row: choose an agent,
 * let main pick the folder and build the plan, show it, execute it once, and
 * close on the state push that proves the scan saw the result.
 *
 * The renderer never holds a path it chose and never re-sends a plan; it holds
 * the `planId` main returned (`docs/architecture/ipc.md`).
 */

export type InstallSheet =
  | {
      readonly kind: 'preview'
      readonly agentId: AgentId
      readonly planId: string
      readonly plan: WritePlan
    }
  | {
      readonly kind: 'running'
      readonly agentId: AgentId
      readonly planId: string
      readonly plan: WritePlan
      /** The revision when the write started; the first push above it closes the sheet. */
      readonly revision: number
    }
  | {
      readonly kind: 'committed'
      readonly agentId: AgentId
      readonly plan: WritePlan
      readonly revision: number
    }
  | {
      readonly kind: 'failed'
      readonly agentId: AgentId
      readonly plan: WritePlan
      readonly step: WriteStep
      readonly backupId?: string
    }
  | {
      readonly kind: 'expired'
      readonly agentId: AgentId
      readonly plan?: WritePlan
    }
  | {
      readonly kind: 'refused'
      readonly agentId: AgentId
      readonly code: IpcErrorCode
    }

export const useInstallFlow = () => {
  const store = useAppStateStore()
  const sheet = ref<InstallSheet | null>(null)

  const targets = computed(() => deriveInstallTargets(store.state?.adapters ?? [], store.state?.scan ?? null))
  const canInstall = computed(() => targets.value.some((target) => target.isAvailable))
  const isOpen = computed(() => sheet.value !== null)
  const isRunning = computed(() => sheet.value?.kind === 'running')

  const preview = async (agentId: AgentId): Promise<void> => {
    const reply = await previewInstall({ agentId })
    if (!reply.ok) {
      sheet.value = { kind: 'refused', agentId, code: reply.error.code }
      return
    }
    if (reply.data.kind === 'cancelled') {
      sheet.value = null
      return
    }

    sheet.value = {
      kind: 'preview',
      agentId,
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
      agentId: current.agentId,
      planId: current.planId,
      plan: current.plan,
      revision,
    }

    const reply = await executeWrite(current.planId)
    if (!reply.ok) {
      if (reply.error.code === 'plan-stale') {
        sheet.value = { kind: 'expired', agentId: current.agentId, plan: current.plan }
      } else {
        sheet.value = {
          kind: 'refused',
          agentId: current.agentId,
          code: reply.error.code,
        }
      }
      return
    }

    if (reply.data.status === 'committed') {
      sheet.value = {
        kind: 'committed',
        agentId: current.agentId,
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
      agentId: current.agentId,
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

  /** `preview again` costs the folder picker a second time for a path install. */
  const previewAgain = async (): Promise<void> => {
    const current = sheet.value
    if (current === null) return
    await preview(current.agentId)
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
