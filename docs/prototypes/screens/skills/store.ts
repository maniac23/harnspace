import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

import { SKILLS_BY_KEY, type InstallationFixture, type SkillFixture } from './fixtures'
import { isSkillsState, type SkillsState } from './state'
import { STATE_FACTS, type SheetScenario } from './views'

/** The row menu is anchored to its trigger's viewport edge, outside the table's paint order. */
export interface OpenMenuState {
  readonly installation: InstallationFixture
  readonly x: number
  readonly y: number
}

/**
 * Which state the prototype is drawing, plus the three pieces a reviewer can
 * move without the bar: the filter, an open Installation menu and the write
 * sheet. It is page state, not app state: no main process, no bridge, nothing
 * persisted. The selection is not here — it is the route, as it is in the app.
 */
export const useSkillsPrototypeStore = defineStore('skills-prototype', () => {
  const state = ref<SkillsState>('selected')
  const facts = computed(() => STATE_FACTS[state.value])

  const filter = ref(facts.value.filter)
  const sheet = ref<SheetScenario | null>(facts.value.sheet)
  const openMenu = ref<OpenMenuState | null>(null)

  /** The rows this state's scan produced; empty when it read nothing. */
  const inventory = computed<readonly SkillFixture[]>(() => {
    const current = facts.value
    if (!current.hasInventory) return []
    const hidden = new Set(current.hiddenKeys ?? [])
    return SKILLS_BY_KEY.filter((skill) => !hidden.has(skill.key))
  })

  const select = (id: string): void => {
    if (!isSkillsState(id)) return
    state.value = id
    const next = STATE_FACTS[id]
    filter.value = next.filter
    sheet.value = next.sheet
    openMenu.value = null
  }

  const clearFilter = (): void => {
    filter.value = ''
    // The bar must not keep claiming a query that has been cleared.
    if (state.value === 'filter-empty') state.value = 'selected'
  }

  /** `Esc` on a selection returns the route to `/skills`; the bar follows it. */
  const markNothingSelected = (): void => {
    state.value = 'nothing-selected'
  }

  const openSheet = (scenario: SheetScenario): void => {
    openMenu.value = null
    sheet.value = scenario
  }

  const closeSheet = (): void => {
    sheet.value = null
  }

  const toggleMenu = (installation: InstallationFixture, x: number, y: number): void => {
    openMenu.value =
      openMenu.value?.installation === installation ? null : { installation, x, y }
  }

  const closeMenu = (): void => {
    openMenu.value = null
  }

  /** The stale shape is a route that this scan's inventory cannot answer. */
  const skillByName = (name: string): SkillFixture | undefined =>
    inventory.value.find((skill) => skill.key === name)

  return {
    state,
    facts,
    filter,
    sheet,
    openMenu,
    inventory,
    select,
    clearFilter,
    markNothingSelected,
    openSheet,
    closeSheet,
    toggleMenu,
    closeMenu,
    skillByName,
  }
})
