import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'

import type { CopyFeedbackFact, McpDetailView, McpRowView, UnavailableSourceFact } from './views'
import { STATE_FACTS, buildDetail, buildRows } from './views'
import { isMcpState, type McpState } from './state'

/**
 * Which state the prototype is drawing, plus the two pieces a reviewer can move
 * without the bar: the text filter and the copy feedback. It is page state, not
 * app state: no main process, no bridge, nothing persisted. The selection is
 * the route, as it is in the app.
 */
export const useMcpPrototypeStore = defineStore('mcp-prototype', () => {
  const state = ref<McpState>('table')
  const facts = computed(() => STATE_FACTS[state.value])

  const filter = ref(facts.value.filter)
  const copyFeedback = ref<CopyFeedbackFact | null>(facts.value.copyFeedback ?? null)

  const warning = computed<UnavailableSourceFact | null>(() => facts.value.unavailable ?? null)
  const empty = computed(() => facts.value.empty ?? null)
  const scanning = computed(() => facts.value.scanning === true)
  const copyFails = computed(() => facts.value.copyFails === true)

  /** The rows this state's scan produced, before the filter narrows them. */
  const rows = computed<readonly McpRowView[]>(() => buildRows(facts.value.rowKeys, warning.value ?? undefined))

  /** The filter hides rows; it never rewrites a cell or clears the table's meaning. */
  const visibleRows = computed<readonly McpRowView[]>(() => {
    const query = filter.value.trim().toLowerCase()
    if (query === '') return rows.value
    return rows.value.filter(
      (row) => row.name.toLowerCase().includes(query) || row.key.toLowerCase().includes(query),
    )
  })

  const leaveFilterEmpty = (): void => {
    if (state.value === 'filter-empty' && filter.value.trim() === '') state.value = 'table'
  }

  const select = (id: string): void => {
    if (!isMcpState(id)) return
    state.value = id
    filter.value = STATE_FACTS[id].filter
    copyFeedback.value = STATE_FACTS[id].copyFeedback ?? null
  }

  const clearFilter = (): void => {
    filter.value = ''
    leaveFilterEmpty()
  }

  /** The field and the state cannot disagree: clearing the query also leaves the no-match state. */
  watch(filter, leaveFilterEmpty)

  const setCopyFeedback = (
    name: string,
    agentId: CopyFeedbackFact['agentId'],
    kind: CopyFeedbackFact['kind'],
  ): void => {
    copyFeedback.value = { name, agentId, kind }
  }

  const clearCopyFeedback = (): void => {
    copyFeedback.value = null
  }

  const detailFor = (key: string): McpDetailView | undefined =>
    buildDetail(key, warning.value ?? undefined)

  return {
    state,
    facts,
    filter,
    copyFeedback,
    warning,
    empty,
    scanning,
    copyFails,
    visibleRows,
    select,
    clearFilter,
    setCopyFeedback,
    clearCopyFeedback,
    detailFor,
  }
})
