import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

import type { AgentId } from '../../../../src/shared/agents'
import type { Theme } from '../../../../src/shared/ipc/state'
import type { AgentAvailability } from '../../../../src/renderer/src/derive/agents'
import { THEME_OPTIONS } from '../../../../src/renderer/src/derive/theme'

import { AGENTS } from '../agents/fixtures'
import { isSettingsState, type SettingsState } from './state'
import { type DiagnosticsResult, STATE_FACTS } from './views'

/**
 * Which state the prototype is drawing, plus the controls a reviewer can move
 * without reproducing the app. It is page state, not app state: no main
 * process, no bridge, nothing persisted. Selecting a state resets the controls
 * to that state's facts so the next shot starts from one answer, not a mixture.
 */
export const useSettingsPrototypeStore = defineStore('settings-prototype', () => {
  const state = ref<SettingsState>('ordinary')
  const facts = computed(() => STATE_FACTS[state.value])

  const selection = ref<readonly AgentId[]>([...STATE_FACTS.ordinary.selection])
  const theme = ref<Theme>(STATE_FACTS.ordinary.theme)
  const diagnosticsResult = ref<DiagnosticsResult | undefined>(STATE_FACTS.ordinary.diagnosticsResult)

  const agents = AGENTS

  const availabilityOf = (agentId: AgentId): AgentAvailability => facts.value.availability[agentId]

  const isSelected = (agentId: AgentId): boolean => selection.value.includes(agentId)

  const isDegraded = (agentId: AgentId): boolean => facts.value.degradedAgentIds?.includes(agentId) ?? false

  const hasNoAgents = computed(() => selection.value.length === 0)

  const select = (id: string): void => {
    if (!isSettingsState(id)) return
    state.value = id
    selection.value = [...facts.value.selection]
    theme.value = facts.value.theme
    diagnosticsResult.value = facts.value.diagnosticsResult
  }

  const toggleAgent = (agentId: AgentId, isChecked: boolean): void => {
    selection.value = isChecked
      ? [...selection.value.filter((candidate) => candidate !== agentId), agentId]
      : selection.value.filter((candidate) => candidate !== agentId)
  }

  const chooseTheme = (value: string): void => {
    const option = THEME_OPTIONS.find((candidate) => candidate.value === value)
    if (option !== undefined) theme.value = option.value
  }

  const copyDiagnostics = (): void => {
    diagnosticsResult.value = 'copied'
  }

  return {
    state,
    facts,
    selection,
    theme,
    diagnosticsResult,
    agents,
    availabilityOf,
    isSelected,
    isDegraded,
    hasNoAgents,
    select,
    toggleAgent,
    chooseTheme,
    copyDiagnostics,
  }
})
