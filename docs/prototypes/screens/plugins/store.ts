import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

import type { AgentId } from '../../../../src/shared/agents'
import type { KindState } from '../../../../src/shared/scan'

import { PLUGIN_GROUPS, type PluginDetail, type PluginFixture } from './fixtures'
import { isPluginsState, type PluginsState } from './state'
import { STATE_FACTS, sourceWarning, type SourceWarningFact } from './views'

/** One agent's group as this state draws it: its rows, and how much was read. */
export interface VisiblePluginGroup {
  readonly agentId: AgentId
  readonly agentName: string
  readonly sourceIds: readonly string[]
  readonly sourcePath: string
  readonly pluginDetail: PluginDetail
  readonly sourceState: KindState
  /** Non-shadowed rows: the group's own count, the rule the shipping derive uses. */
  readonly count: number
  readonly warning: SourceWarningFact | null
  readonly rows: readonly PluginFixture[]
}

/**
 * Which state the prototype is drawing. It is page state, not app state: no
 * main process, no bridge, nothing persisted. There is no selection — plugins
 * have no detail route — so the route is not part of this store.
 */
export const usePluginsPrototypeStore = defineStore('plugins-prototype', () => {
  const state = ref<PluginsState>('all-plugins')
  const facts = computed(() => STATE_FACTS[state.value])

  /**
   * The groups a state shows. A clean group with no rows is not drawn, because
   * five empty cards would say nothing; a degraded group is drawn even with no
   * rows, because "could not read" is not "has none".
   */
  const groups = computed<readonly VisiblePluginGroup[]>(() => {
    const current = facts.value
    if (current.mode !== 'list') return []

    const rowKeys = new Set(current.rowKeys)
    return PLUGIN_GROUPS.flatMap((group): VisiblePluginGroup[] => {
      const sourceState = current.sourceStates?.[group.agentId] ?? 'ok'
      const rows = sourceState === 'unreadable' ? [] : group.rows.filter((row) => rowKeys.has(row.key))
      if (rows.length === 0 && sourceState === 'ok') return []
      return [
        {
          ...group,
          sourceState,
          count: rows.filter((row) => row.isShadowed !== true).length,
          warning: sourceWarning(group.agentName, sourceState),
          rows,
        },
      ]
    })
  })

  const select = (id: string): void => {
    if (!isPluginsState(id)) return
    state.value = id
  }

  return { state, facts, groups, select }
})
