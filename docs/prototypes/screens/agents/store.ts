import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

import type { AgentId } from '../../../../src/shared/agents'
import type { ResourceKind } from '../../../../src/shared/scan'
import type { AgentDisplayState } from '../../../../src/renderer/src/derive/agents'

import { AGENTS } from './fixtures'
import { isAgentsState, type AgentsState } from './state'
import { type BrokenFact, type DegradationFact, type KindCounts, STATE_FACTS } from './views'

/**
 * Which state the prototype is drawing. It is page state, not app state: no
 * main process, no bridge, nothing persisted. There is no filter and no
 * selection control — the screen has neither — so the bar is the only thing a
 * reviewer moves.
 */
export const useAgentsPrototypeStore = defineStore('agents-prototype', () => {
  const state = ref<AgentsState>('ordinary')
  const facts = computed(() => STATE_FACTS[state.value])

  const agents = AGENTS

  const isSelected = (agentId: AgentId): boolean => facts.value.selection.includes(agentId)

  /**
   * Selection first, then the observation. A deselected agent says so whichever
   * way its directory is; an observed one says available or not available; one
   * the scan never saw says unknown, and never "not available".
   */
  const displayOf = (agentId: AgentId): AgentDisplayState => {
    if (!isSelected(agentId)) return 'not-selected'
    return facts.value.observations[agentId].availability
  }

  const countsOf = (agentId: AgentId): KindCounts => facts.value.observations[agentId].counts

  const degradationOf = (agentId: AgentId, kind: ResourceKind): DegradationFact | undefined =>
    facts.value.degradations?.find((entry) => entry.agentId === agentId && entry.kind === kind)

  const brokenOf = (agentId: AgentId, kind: ResourceKind): BrokenFact | undefined =>
    facts.value.broken?.find((entry) => entry.agentId === agentId && entry.kind === kind)

  const select = (id: string): void => {
    if (!isAgentsState(id)) return
    state.value = id
  }

  return {
    state,
    facts,
    agents,
    isSelected,
    displayOf,
    countsOf,
    degradationOf,
    brokenOf,
    select,
  }
})
