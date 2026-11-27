<template>
  <div class="min-h-0 flex-1 overflow-y-auto" data-testid="mcp-scroll">
    <div class="mx-auto flex w-full max-w-6xl flex-col gap-4 px-8 pt-8 pb-12">
      <PageHeader title="MCP servers">
        <template #breadcrumbs>
          <span>Inventory</span>
          <span class="px-1.5">›</span>
          <span>MCP servers</span>
        </template>
        <template #description>Every MCP server across your selected agents.</template>
        <template #actions>
          <Pill :variant="freshnessOk ? 'ok' : 'neutral'" size="md" dot class="h-7 gap-2 px-3.5">
            {{ freshnessLabel }}
          </Pill>
          <Button variant="secondary" size="lg" :title="RESCAN_TITLE">
            <RefreshCw :size="16" :stroke-width="1.5" aria-hidden="true" />
            Rescan
          </Button>
          <Button as-child size="lg">
            <RouterLink to="/dashboard">
              Open Dashboard
              <ArrowUpRight :size="16" :stroke-width="1.5" aria-hidden="true" />
            </RouterLink>
          </Button>
        </template>
      </PageHeader>

      <template v-if="empty !== null">
        <EmptyState data-testid="mcp-empty">
          <template #icon>
            <component :is="emptyIcon" :size="20" :stroke-width="1.5" aria-hidden="true" />
          </template>
          <template #title>{{ empty.title }}</template>
          <template #description>
            <span>{{ empty.description }}</span>
            <span
              v-if="empty.sources === true"
              class="mt-2 flex flex-col gap-y-0.5 font-mono text-caption text-ink-subtle"
            >
              <template v-for="agent in AGENTS" :key="agent.id">
                <span v-for="path in agent.paths" :key="path">{{ path }}</span>
              </template>
            </span>
          </template>
          <template #action>
            <Button v-if="empty.action.to !== undefined" as-child variant="secondary" size="sm">
              <RouterLink :to="empty.action.to">{{ empty.action.label }}</RouterLink>
            </Button>
            <Button v-else variant="secondary" size="sm" :title="RESCAN_TITLE">{{ empty.action.label }}</Button>
          </template>
        </EmptyState>
      </template>

      <template v-else>
        <div class="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
          <div class="w-72 max-w-full shrink-0">
            <SearchField
              v-model="store.filter"
              placeholder="Filter servers…"
              shortcut="⌘F"
              data-testid="mcp-filter"
            />
          </div>

          <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-caption text-ink-subtle">
            <span class="inline-flex items-center gap-1.5">
              <span class="font-mono text-mono text-ink">http</span>
              present
            </span>
            <span class="inline-flex items-center gap-1.5">
              <span class="text-ink-muted">—</span>
              absent
            </span>
            <span class="inline-flex items-center gap-1.5 text-status-drifted">
              <CircleHelp :size="14" :stroke-width="1.5" aria-hidden="true" />
              Unknown
            </span>
          </div>
        </div>

        <RowHighlight surface-class="rounded-none" class="overflow-hidden rounded-card border border-border bg-surface">
          <!-- No spinner or skeleton: a scan of this size is quick, and the old
               result is the honest thing to keep on screen while it runs. -->
          <p
            v-if="store.scanning"
            role="status"
            class="flex items-center gap-2 border-b border-border px-4 py-2 text-small text-ink-muted"
            data-testid="mcp-scanning"
          >
            <RefreshCw :size="14" :stroke-width="1.5" class="shrink-0 text-ink-subtle" aria-hidden="true" />
            <span><span class="font-medium text-ink">Scanning…</span> the table is from the last completed scan.</span>
          </p>

          <!-- Persistent, not a toast: an unreadable column must not read as
               "this agent has none of these". One strip names the source. -->
          <div
            v-if="warning !== null"
            class="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 border-b border-border bg-status-drifted-tint px-4 py-2.5"
            data-testid="mcp-source-warning"
          >
            <CircleAlert
              :size="16"
              :stroke-width="1.5"
              class="shrink-0 text-status-drifted"
              aria-hidden="true"
            />
            <p class="min-w-0 flex-1 text-small text-ink-muted">{{ warningCopy }}</p>
            <Button variant="ghost" size="sm" class="shrink-0" :title="REVEAL_TITLE">
              <ExternalLink :size="14" :stroke-width="1.5" aria-hidden="true" />
              Reveal in Finder
            </Button>
          </div>

          <table class="w-full table-fixed border-collapse text-base" data-testid="mcp-table">
            <caption class="sr-only">
              MCP servers by agent: a transport is present, an em dash is absent, Unknown is an unread source.
            </caption>
            <colgroup>
              <col class="w-64" />
              <col v-for="agent in AGENTS" :key="agent.id" />
              <col class="w-28" />
            </colgroup>
            <thead>
              <tr>
                <th
                  scope="col"
                  class="border-b border-border px-5 py-3 text-left align-bottom text-small font-medium text-ink-muted"
                >
                  Server
                </th>
                <th
                  v-for="agent in AGENTS"
                  :key="agent.id"
                  scope="col"
                  class="border-b border-border px-3 py-3 text-left align-bottom"
                  :class="columnNote(agent.id) !== null ? 'bg-status-drifted-tint' : ''"
                  :data-mcp-column="agent.id"
                  :aria-label="agent.name"
                >
                  <span class="flex items-center gap-1.5 whitespace-nowrap text-small font-medium text-ink-muted">
                    <McpAgentMark :agent="agent.id" :size="16" />
                    {{ agent.shortName }}
                  </span>
                  <span
                    v-if="columnNote(agent.id) !== null"
                    class="mt-1 flex items-center gap-1.5 text-caption font-normal text-status-drifted"
                  >
                    <CircleAlert :size="14" :stroke-width="1.5" aria-hidden="true" />
                    {{ columnNote(agent.id) }}
                  </span>
                </th>
                <th
                  scope="col"
                  class="border-b border-border px-3 py-3 text-left align-bottom text-small font-medium text-ink-muted"
                >
                  Status
                </th>
              </tr>
            </thead>
            <tbody>
              <template v-for="row in store.visibleRows" :key="row.key">
                <tr
                  data-highlight-row
                  class="cursor-pointer border-t border-border focus-within:bg-accent-tint"
                  data-testid="mcp-row"
                  :data-mcp-key="row.key"
                  @click="open(row)"
                >
                  <td class="px-5 py-3 align-middle">
                    <RouterLink
                      :to="{ name: 'mcp-detail', params: { name: row.key } }"
                      class="block min-w-0 break-words text-base-medium text-ink hover:underline"
                      data-testid="mcp-name"
                      :data-mcp-key="row.key"
                      @click.stop
                    >
                      {{ row.name }}
                    </RouterLink>
                    <span class="ds-tabular mt-0.5 block text-caption text-ink-subtle">
                      {{ row.presentCount }} of {{ AGENTS.length }} agents
                    </span>
                  </td>
                  <td
                    v-for="cell in row.cells"
                    :key="cell.agentId"
                    class="px-3 py-3 align-middle"
                    data-testid="mcp-cell"
                    :data-presence="cell.presence"
                    :data-agent="cell.agentId"
                    :aria-label="cellLabel(cell)"
                  >
                    <template v-if="cell.presence === 'absent'">
                      <span class="text-ink-subtle" aria-hidden="true">—</span>
                      <span class="sr-only">Absent</span>
                    </template>
                    <span
                      v-else-if="cell.presence === 'unknown'"
                      class="inline-flex items-center gap-1.5 text-caption font-medium text-status-drifted"
                      data-testid="mcp-cell-unknown"
                    >
                      <CircleHelp :size="14" :stroke-width="1.5" class="shrink-0" aria-hidden="true" />
                      Unknown
                    </span>
                    <template v-else-if="cell.problem !== undefined">
                      <span class="flex items-center gap-1.5 text-caption font-medium text-status-broken">
                        <TriangleAlert :size="14" :stroke-width="1.5" class="shrink-0" aria-hidden="true" />
                        Broken
                      </span>
                      <span class="mt-0.5 block font-mono text-mono text-ink-subtle">{{ cell.transport ?? 'unknown' }}</span>
                    </template>
                    <span v-else class="font-mono text-mono text-ink">{{ cell.transport ?? 'unknown' }}</span>
                  </td>
                  <td class="px-3 py-3 align-middle" data-testid="mcp-row-status">
                    <StatusChip v-if="rowStatus(row) !== null" :status="rowStatus(row) ?? 'healthy'" />
                    <template v-else>
                      <span class="text-ink-subtle" aria-hidden="true">—</span>
                      <span class="sr-only">Status unavailable while a source is unread</span>
                    </template>
                  </td>
                </tr>
              </template>

              <tr v-if="store.visibleRows.length === 0" data-testid="mcp-no-match">
                <td :colspan="AGENTS.length + 2" class="px-5 py-10">
                  <div class="flex flex-col items-center gap-2 text-center">
                    <SearchX :size="20" :stroke-width="1.5" class="text-ink-subtle" aria-hidden="true" />
                    <p class="text-base-medium text-ink">No servers match “{{ store.filter.trim() }}”.</p>
                    <p class="text-small text-ink-muted">
                      The filter hides rows; every cell still means what it meant before.
                    </p>
                    <Button variant="ghost" size="sm" class="mt-1" data-testid="mcp-clear-filter" @click="clear">
                      Clear the filter
                    </Button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </RowHighlight>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import {
  ArrowUpRight,
  Bot,
  CircleAlert,
  CircleHelp,
  ExternalLink,
  FileWarning,
  Radar,
  RefreshCw,
  SearchX,
  TriangleAlert,
} from '@lucide/vue'
import { computed, nextTick } from 'vue'
import { RouterLink, useRouter } from 'vue-router'

import Button from '@/components/ui/Button/Button.vue'
import EmptyState from '@/components/ui/EmptyState/EmptyState.vue'
import PageHeader from '@/components/ui/PageHeader/PageHeader.vue'
import Pill from '@/components/ui/Pill/Pill.vue'
import RowHighlight from '@/components/ui/RowHighlight/RowHighlight.vue'
import SearchField from '@/components/ui/SearchField/SearchField.vue'
import StatusChip from '../shared/StatusChip.vue'

import { REVEAL_TITLE, RESCAN_TITLE } from '../shared/no-ops'
import type { AgentId } from '../../../../src/shared/agents'
import { AGENTS } from './fixtures'
import McpAgentMark from './McpAgentMark.vue'
import { useMcpPrototypeStore } from './store'
import type { McpCellView, McpRowView } from './views'

/**
 * The MCP table: one row per normalised name, one column per selected agent,
 * then a derived status. The status is not a new model: a row is Broken when it
 * has a problem and Healthy when it does not; the column is the reference's
 * idea expressed with the app's existing words.
 *
 * A transport means present, a dash means absent, and Unknown means that
 * agent's source could not be read. A name is a link; the rest of the row is a
 * mouse convenience, not a second control.
 *
 * The filter is this issue's addition (acceptance: filtering hides rows without
 * changing what a cell means), so it sits beside the table rather than in a
 * toolbar. The source strip is attached to the table, not floated above it: one
 * strip for the whole column, never a mark repeated in every row. A Broken
 * row's full diagnostic sits in its own strip below the values, so the table's
 * rows stay even.
 */
const store = useMcpPrototypeStore()
const router = useRouter()

const EMPTY_ICONS = {
  scan: Radar,
  agents: Bot,
  search: SearchX,
  source: FileWarning,
} as const

const empty = computed(() => store.empty)
const emptyIcon = computed(() => EMPTY_ICONS[empty.value?.icon ?? 'scan'])
const warning = computed(() => store.warning)

/** A green freshness pill only when a scan actually finished; unreadable sources are neutral. */
const freshnessOk = computed(
  () => !['no-scan', 'no-scan-detail', 'no-agents', 'no-source'].includes(store.state),
)
const freshnessLabel = computed(() => store.facts.freshness.replace(' minutes ', ' min '))

const warningCopy = computed(() => {
  const current = warning.value
  if (current === null) return ''
  const condition = current.reason === 'unreadable' ? 'could not be read' : 'was only partly read'
  const consequence =
    current.reason === 'unreadable' ? 'so that column is unknown rather than empty.' : 'so that column is incomplete rather than empty.'
  return `${current.agentName}’s MCP configuration ${condition}, ${consequence}`
})

/**
 * Row health is only an aggregate when every selected source was read. With an
 * unreadable or partial column, "Healthy" would overclaim; the known Broken
 * rows still say so, and the rest leave the column empty for the strip to
 * explain.
 */
const rowStatus = (row: McpRowView): 'healthy' | 'broken' | null => {
  if (row.problems.length > 0) return 'broken'
  return warning.value === null ? 'healthy' : null
}

const columnNote = (agentId: AgentId): string | null => {
  const current = warning.value
  if (current === null || current.agentId !== agentId) return null
  return current.reason === 'unreadable' ? 'Unreadable' : 'Partial'
}

const cellLabel = (cell: McpCellView): string => {
  if (cell.presence === 'present') return `${cell.agentName}: ${cell.transport ?? 'unknown'}`
  return `${cell.agentName}: ${cell.presence}`
}

const open = (row: McpRowView): void => {
  // The copy sentence belongs to the panel it happened in; leaving that route
  // ends it, as the app's copy does.
  store.clearCopyFeedback()
  void router.push({ name: 'mcp-detail', params: { name: row.key } })
}

const clear = (): void => {
  store.clearFilter()
  void nextTick(() => document.querySelector<HTMLInputElement>('[data-testid="mcp-filter"]')?.focus())
}
</script>
