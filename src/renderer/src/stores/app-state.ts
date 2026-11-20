import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

import { channelContracts } from '../../../shared/ipc/channels'
import type { IpcChannel } from '../../../shared/ipc/names'
import type { AppState, Theme } from '../../../shared/ipc/state'
import { RESOURCE_KINDS, type ResourceKind } from '../../../shared/scan'
import { readAppState, subscribeToState } from '../bridge/client'
import { issuesOf, reportContractViolation } from '../diagnostics/report'

const ZERO_COUNTS: Record<ResourceKind, number> = { skill: 0, plugin: 0, mcp: 0 }

/**
 * The one read model. Every push is parsed through the registry's own success
 * schema before it is applied, and the store only moves forward, so a late
 * arrival cannot undo a newer state. Everything else — counts, availability,
 * attention — is derived here, never in main.
 */
export const useAppStateStore = defineStore('appState', () => {
  const state = ref<AppState | null>(null)
  let isStarted = false

  /** Applies a whole state, and reports it rather than trusting it. */
  const ingest = (raw: unknown, channel: IpcChannel = 'app:state-changed'): boolean => {
    // `app:state-changed` has no registry row, so its payload is parsed with
    // `app:state`'s success schema. That gap is recorded, not closed, here: a
    // push contract would belong beside `app:state`'s in the channel table.
    const parsed = channelContracts['app:state'].success.safeParse(raw)
    if (!parsed.success) {
      reportContractViolation(channel, issuesOf(parsed.error))
      return false
    }

    if (state.value !== null && parsed.data.revision <= state.value.revision) return false

    state.value = parsed.data
    return true
  }

  /** The boot read, then the push stream. Subscribed before the read so no push is missed. */
  const start = async (): Promise<void> => {
    if (isStarted) return
    isStarted = true

    subscribeToState((pushed) => ingest(pushed))

    const boot = await readAppState()
    if (boot.ok) ingest(boot.data, 'app:state')
  }

  const counts = computed<Record<ResourceKind, number>>(() => {
    const totals = { ...ZERO_COUNTS }
    for (const agent of state.value?.scan?.agents ?? []) {
      for (const kind of RESOURCE_KINDS) totals[kind] += agent.counts[kind]
    }
    return totals
  })

  const availableAgentCount = computed(
    () => (state.value?.scan?.agents ?? []).filter((agent) => agent.available).length,
  )

  const appVersion = computed(() => state.value?.appVersion ?? null)
  const theme = computed<Theme>(() => state.value?.settings.theme ?? 'system')

  return { state, ingest, start, counts, availableAgentCount, appVersion, theme }
})
