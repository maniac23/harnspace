import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

import type { AgentId } from '../../../../src/shared/agents'
import type { InstallTarget } from '../../../../src/renderer/src/derive/install'
import {
  otherReadersFor,
  SKILLS_BY_KEY,
  summaryStatus,
  type InstallationFixture,
  type SkillFixture,
} from './fixtures'
import { isSkillsState, type SkillsState } from './state'
import { STATE_FACTS, type SheetScenario } from './views'

/** The row menu is anchored to its trigger's viewport edge, outside the table's paint order. */
export interface OpenMenuState {
  readonly installation: InstallationFixture
  readonly x: number
  readonly y: number
}

/** The detail header's menu, anchored the same way. */
export interface OpenSkillMenuState {
  readonly x: number
  readonly y: number
}

/**
 * Step one of an install: the writable agents, anchored to whichever control
 * opened the list. `resourceName` and `folder` are the skill the next sheet
 * previews — a chosen folder for the header's new skill, or the selected skill
 * for a copy from an Installation card.
 */
export interface InstallTargetsState {
  readonly x: number
  readonly y: number
  readonly targets: readonly InstallTarget[]
  readonly resourceName: string
  readonly folder: string
  readonly fileCount: number
  readonly totalBytes: number
}

/** The status chips above the list. `issues` is Drifted plus Broken. */
export const STATUS_FACETS = ['all', 'managed', 'detected', 'issues'] as const

export type StatusFacet = (typeof STATUS_FACETS)[number]

const matchesFacet = (skill: SkillFixture, facet: StatusFacet): boolean => {
  if (facet === 'all') return true
  const status = summaryStatus(skill)
  if (facet === 'issues') return status === 'drifted' || status === 'broken'
  return status === facet
}

/**
 * Which state the prototype is drawing, plus the pieces a reviewer can move
 * without the bar: the text filter, the status facet, an open Installation
 * menu, the detail header's menu, the install target list and the write sheet.
 * It is page state, not app state: no main process, no bridge, nothing
 * persisted. The selection is not here — it is the route, as it is in the app.
 */
export const useSkillsPrototypeStore = defineStore('skills-prototype', () => {
  const state = ref<SkillsState>('selected')
  const facts = computed(() => STATE_FACTS[state.value])

  const filter = ref(facts.value.filter)
  const facet = ref<StatusFacet>('all')
  const sheet = ref<SheetScenario | null>(facts.value.sheet)
  const installTargets = ref<InstallTargetsState | null>(null)
  /** Bumped by the bar so the same state can re-open the target list from its control. */
  const installTargetsRequest = ref(0)
  const openMenu = ref<OpenMenuState | null>(null)
  const openSkillMenu = ref<OpenSkillMenuState | null>(null)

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
    facet.value = 'all'
    sheet.value = next.sheet
    installTargets.value = null
    if (next.installTargets === true) installTargetsRequest.value += 1
    openMenu.value = null
    openSkillMenu.value = null
  }

  const clearFilter = (): void => {
    filter.value = ''
    facet.value = 'all'
    // The bar must not keep claiming a query that has been cleared.
    if (state.value === 'filter-empty') state.value = 'selected'
  }

  /** `Esc` on a selection returns the route to `/skills`; the bar follows it. */
  const markNothingSelected = (): void => {
    state.value = 'nothing-selected'
  }

  const openSheet = (scenario: SheetScenario): void => {
    installTargets.value = null
    openMenu.value = null
    openSkillMenu.value = null
    sheet.value = scenario
  }

  const closeSheet = (): void => {
    sheet.value = null
  }

  /** A preview's confirm starts the write; the prototype stops at running. */
  const runSheet = (): void => {
    const current = sheet.value
    if (current === null) return
    sheet.value = { ...current, phase: 'running' }
  }

  const openInstallTargets = (input: InstallTargetsState): void => {
    openMenu.value = null
    openSkillMenu.value = null
    installTargets.value = input
  }

  const closeInstallTargets = (): void => {
    installTargets.value = null
  }

  const chooseInstallTarget = (agentId: AgentId): void => {
    const current = installTargets.value
    if (current === null) return
    const target = current.targets.find((candidate) => candidate.agentId === agentId)
    if (target === undefined) return
    openSheet({
      operation: 'install',
      phase: 'preview',
      resourceName: current.resourceName,
      agentId: target.agentId,
      targetPath: `${target.path}/${current.folder}`,
      fileCount: current.fileCount,
      totalBytes: current.totalBytes,
      targetStatus: 'absent',
      otherReaders: otherReadersFor(target.path, target.agentId),
    })
  }

  const toggleMenu = (installation: InstallationFixture, x: number, y: number): void => {
    openSkillMenu.value = null
    installTargets.value = null
    openMenu.value = openMenu.value?.installation === installation ? null : { installation, x, y }
  }

  const closeMenu = (): void => {
    openMenu.value = null
  }

  const toggleSkillMenu = (x: number, y: number): void => {
    openMenu.value = null
    installTargets.value = null
    openSkillMenu.value = openSkillMenu.value === null ? { x, y } : null
  }

  const closeSkillMenu = (): void => {
    openSkillMenu.value = null
  }

  /** The stale shape is a route that this scan's inventory cannot answer. */
  const skillByName = (name: string): SkillFixture | undefined =>
    inventory.value.find((skill) => skill.key === name)

  const matchesStatus = (skill: SkillFixture): boolean => matchesFacet(skill, facet.value)

  return {
    state,
    facts,
    filter,
    facet,
    sheet,
    installTargets,
    installTargetsRequest,
    openMenu,
    openSkillMenu,
    inventory,
    select,
    clearFilter,
    markNothingSelected,
    openSheet,
    closeSheet,
    runSheet,
    openInstallTargets,
    closeInstallTargets,
    chooseInstallTarget,
    toggleMenu,
    closeMenu,
    toggleSkillMenu,
    closeSkillMenu,
    skillByName,
    matchesStatus,
  }
})
