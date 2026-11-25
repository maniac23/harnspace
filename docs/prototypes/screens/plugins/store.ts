import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

import { AGENT_IDS, type AgentId } from '../../../../src/shared/agents'

import { PLUGINS, type PluginFixture } from './fixtures'
import { isPluginsState, type PluginsState } from './state'
import { STATE_FACTS } from './views'

/** A source facet above the list; `null` means the source could not be read, not zero. */
export interface AgentFacet {
  readonly agentId: AgentId | 'all'
  readonly count: number | null
}

/**
 * Which state the prototype is drawing, plus the pieces a reviewer can move
 * without the bar: the text filter and the agent chip. It is page state, not
 * app state: no main process, no bridge, nothing persisted. The selection is
 * not here — it is the route, as it is in the app.
 */
export const usePluginsPrototypeStore = defineStore('plugins-prototype', () => {
  const state = ref<PluginsState>('selected')
  const facts = computed(() => STATE_FACTS[state.value])

  const filter = ref(facts.value.filter)
  const facet = ref<AgentId | 'all'>(facts.value.facet)

  const warning = computed(() => facts.value.sourceWarning ?? null)
  const empty = computed(() => facts.value.empty ?? null)

  /** The rows this state's scan produced; an unreadable source contributes none. */
  const inventory = computed<readonly PluginFixture[]>(() => {
    if (facts.value.mode !== 'list') return []
    const rowKeys = new Set(facts.value.rowKeys)
    return PLUGINS.filter((plugin) => rowKeys.has(plugin.key) && warning.value?.agentId !== plugin.agentId)
  })

  /** The list's one order: registry order and then name, preserved by the fixtures. */
  const textRows = computed<readonly PluginFixture[]>(() => {
    const query = filter.value.trim().toLowerCase()
    if (query === '') return inventory.value
    return inventory.value.filter(
      (plugin) =>
        plugin.name.toLowerCase().includes(query) ||
        (plugin.description !== undefined && plugin.description.toLowerCase().includes(query)),
    )
  })

  /** Every agent that has a row, plus a degraded source so its facet can say it is unknown. */
  const facetAgents = computed<readonly AgentId[]>(() => {
    const present = new Set<AgentId>(inventory.value.map((plugin) => plugin.agentId))
    if (warning.value !== null) present.add(warning.value.agentId)
    return AGENT_IDS.filter((agentId) => present.has(agentId))
  })

  const facetCounts = computed<readonly AgentFacet[]>(() => {
    const counts: AgentFacet[] = [{ agentId: 'all', count: textRows.value.length }]
    for (const agentId of facetAgents.value) {
      const isUnknown = warning.value?.agentId === agentId && warning.value.reason === 'unreadable'
      counts.push({
        agentId,
        count: isUnknown ? null : textRows.value.filter((plugin) => plugin.agentId === agentId).length,
      })
    }
    return counts
  })

  const visibleRows = computed<readonly PluginFixture[]>(() =>
    facet.value === 'all' ? textRows.value : textRows.value.filter((plugin) => plugin.agentId === facet.value),
  )

  const pluginCount = computed(() => inventory.value.length)

  const select = (id: string): void => {
    if (!isPluginsState(id)) return
    state.value = id
    filter.value = STATE_FACTS[id].filter
    facet.value = STATE_FACTS[id].facet
  }

  const clearFilter = (): void => {
    filter.value = ''
    facet.value = 'all'
    // The bar must not keep claiming a query that has been cleared.
    if (state.value === 'filter-empty') state.value = 'selected'
  }

  const markNothingSelected = (): void => {
    state.value = 'nothing-selected'
  }

  const setFacet = (next: AgentId | 'all'): void => {
    facet.value = next
  }

  /** A Dashboard link names an agent; the chip narrows the list to it. */
  const focusAgent = (agentId: AgentId): void => {
    facet.value = agentId
  }

  const pluginBy = (agentId: string, name: string, version?: string): PluginFixture | undefined =>
    inventory.value.find(
      (plugin) =>
        plugin.agentId === agentId && plugin.name === name && (version === undefined || plugin.version === version),
    )

  return {
    state,
    facts,
    filter,
    facet,
    warning,
    empty,
    inventory,
    visibleRows,
    facetCounts,
    pluginCount,
    select,
    clearFilter,
    markNothingSelected,
    setFacet,
    focusAgent,
    pluginBy,
  }
})
