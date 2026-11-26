import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

import { AGENT_IDS, type AgentId } from '../../../../src/shared/agents'
import type { Theme } from '../../../../src/shared/ipc/state'
import type { AgentAvailability } from '@/derive/agents'

import { AGENTS, ORDINARY_UNAVAILABLE } from './fixtures'
import { isSetupState, type SetupState } from './state'
import { LAST_COUNTS, STATE_FACTS, scanProgressFor, type ScanFacts } from './views'

/**
 * Which state the prototype is drawing. It is page state, not app state: no
 * main process, no bridge, nothing persisted. The states bar chooses a whole
 * screen; the checkboxes, theme radios and scan buttons are the few controls a
 * reviewer can move on it without reproducing the machine behind it.
 */
export const useSetupPrototypeStore = defineStore('setup-prototype', () => {
  const state = ref<SetupState>('disclosure')
  const revision = ref(0)

  const facts = computed(() => STATE_FACTS[state.value])

  const selection = ref<readonly AgentId[]>([...facts.value.selection])
  const theme = ref<Theme>(facts.value.theme)

  const isAllUnavailable = computed(() => state.value === 'zero-agents')

  const availabilityOf = (agentId: AgentId): AgentAvailability => {
    if (isAllUnavailable.value) return 'unavailable'
    return ORDINARY_UNAVAILABLE.includes(agentId) ? 'unavailable' : 'available'
  }

  const availableAgents = computed(() => AGENTS.filter((agent) => availabilityOf(agent.id) === 'available'))

  const unavailableAgents = computed(() => AGENTS.filter((agent) => availabilityOf(agent.id) === 'unavailable'))

  /**
   * A scan started on the page is still this prototype's scan: it runs for a
   * moment, then lands on counts so the finished state is reachable by hand as
   * well as from the bar. Selecting another state cancels the pretence.
   */
  const scanOverride = ref<ScanFacts | null>(null)
  let scanRun = 0

  const scanFacts = computed<ScanFacts>(() => scanOverride.value ?? facts.value.scan)

  const SCAN_TIMING = { durationMs: 1800 } as const

  /** A simulated finish needs counts; an untouched "no scan" state has none. */
  const lastCompletedCounts = computed<ScanFacts['counts']>(() =>
    facts.value.scan.counts.skill === null ? LAST_COUNTS : facts.value.scan.counts,
  )

  const startScan = (): void => {
    if (selection.value.length === 0) return

    const run = ++scanRun
    scanOverride.value = {
      phase: 'scanning',
      counts: facts.value.scan.counts,
      agentProgress: scanProgressFor(selection.value),
    }

    window.setTimeout(() => {
      if (scanRun !== run || scanOverride.value?.phase !== 'scanning') return
      scanOverride.value = {
        phase: 'finished',
        counts: lastCompletedCounts.value,
      }
    }, SCAN_TIMING.durationMs)
  }

  const cancelScan = (): void => {
    scanRun += 1
    scanOverride.value = { phase: 'cancelled', counts: facts.value.scan.counts }
  }

  const toggleAgent = (agentId: AgentId, checked: boolean): void => {
    if (availabilityOf(agentId) === 'unavailable') return

    const next = new Set(selection.value)
    if (checked) next.add(agentId)
    else next.delete(agentId)

    selection.value = AGENT_IDS.filter((candidate) => next.has(candidate))
  }

  const chooseTheme = (value: Theme): void => {
    theme.value = value
  }

  const select = (id: string): void => {
    if (!isSetupState(id)) return

    scanRun += 1
    scanOverride.value = null
    state.value = id
    selection.value = [...STATE_FACTS[id].selection]
    theme.value = STATE_FACTS[id].theme
    revision.value += 1
  }

  return {
    state,
    revision,
    facts,
    selection,
    theme,
    availableAgents,
    unavailableAgents,
    availabilityOf,
    scanFacts,
    startScan,
    cancelScan,
    toggleAgent,
    chooseTheme,
    select,
  }
})
