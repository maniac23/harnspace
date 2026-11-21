import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

import { channelContracts } from '../../../shared/ipc/channels'
import type { IpcChannel } from '../../../shared/ipc/names'
import type { AppState, Theme } from '../../../shared/ipc/state'
import { RESOURCE_KINDS, type ResourceKind } from '../../../shared/scan'
import { readAppState, subscribeToState } from '../bridge/client'
import { deriveAttentionSurface, type AttentionSurface } from '../derive/attention'
import { deriveSkillsSurface, type SkillsSurface } from '../derive/skills'
import { issuesOf, reportContractViolation } from '../diagnostics/report'

const ZERO_COUNTS: Record<ResourceKind, number> = { skill: 0, plugin: 0, mcp: 0 }

/**
 * The one read model. Every push is parsed through the registry's own success
 * schema before it is applied; the boot value arrives already parsed by the
 * bridge client. The store only moves forward, so a late arrival cannot undo a
 * newer state. Everything else — counts, availability, attention — is derived
 * here, never in main.
 */
export const useAppStateStore = defineStore('appState', () => {
  const state = ref<AppState | null>(null)
  let isStarted = false

  /** Applies a state that has already crossed the wire schema: revision rule and assignment only. */
  const applyState = (next: AppState): boolean => {
    if (state.value !== null && next.revision <= state.value.revision) return false

    state.value = next
    return true
  }

  /** The validating door for an unknown payload: refuse and report before applying. */
  const ingest = (raw: unknown, channel: IpcChannel = 'app:state-changed'): boolean => {
    // `app:state-changed` has no registry row, so its payload is parsed with
    // `app:state`'s success schema. That gap is recorded, not closed, here: a
    // push contract would belong beside `app:state`'s in the channel table.
    const parsed = channelContracts['app:state'].success.safeParse(raw)
    if (!parsed.success) {
      reportContractViolation(channel, issuesOf(parsed.error))
      return false
    }

    return applyState(parsed.data)
  }

  /** The boot read, then the push stream. Subscribed before the read so no push is missed. */
  const start = async (): Promise<void> => {
    if (isStarted) return
    isStarted = true

    subscribeToState((pushed) => ingest(pushed))

    const boot = await readAppState()
    if (boot.ok) applyState(boot.data)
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

  /** The Skills list, derived once from the pushed state (no per-row channel). */
  const skills = computed<SkillsSurface>(() =>
    deriveSkillsSurface(state.value?.scan ?? null, state.value?.adapters ?? []),
  )

  /** Broken and Drifted live Installations, for the Dashboard's attention list. */
  const attention = computed<AttentionSurface>(() =>
    deriveAttentionSurface(state.value?.scan ?? null, state.value?.adapters ?? []),
  )

  return { state, ingest, start, counts, availableAgentCount, appVersion, theme, skills, attention }
})
