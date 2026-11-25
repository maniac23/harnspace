import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

import { STATE_FACTS } from './views'
import { isDashboardState, type DashboardState } from './state'

/**
 * Which state the prototype is drawing, and the facts that state says. It is
 * page state, not app state: no main process, no bridge, and nothing persisted.
 * Pinia is used because two components read it — the states bar and the screen
 * — and the conventions keep a shared ref out of a module.
 */
export const useDashboardPrototypeStore = defineStore('dashboard-prototype', () => {
  const state = ref<DashboardState>('attention')
  const facts = computed(() => STATE_FACTS[state.value])

  const select = (id: string): void => {
    if (isDashboardState(id)) state.value = id
  }

  return { state, facts, select }
})
