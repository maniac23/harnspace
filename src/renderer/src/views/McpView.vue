<template>
  <main class="flex min-h-0 flex-1 flex-col bg-canvas" data-testid="mcp">
    <div class="flex w-full flex-col gap-5 px-8 pt-8 pb-12">
      <PageHeader title="MCP servers">
        <template #breadcrumbs>
          <span>Inventory</span>
          <span class="px-1.5" aria-hidden="true">›</span>
          <span>MCP servers</span>
        </template>
        <template #description>
          Every MCP server name any selected agent configures, with how each one reaches it.
        </template>
        <template #actions>
          <Pill :variant="store.state?.scan == null ? 'neutral' : 'ok'" size="md" dot data-testid="mcp-freshness">
            {{ freshness }}
          </Pill>
          <Button
            variant="secondary"
            size="lg"
            :disabled="store.isScanning"
            data-testid="mcp-header-rescan"
            @click="rescan"
          >
            <RefreshCw :size="16" :stroke-width="1.5" aria-hidden="true" />
            Rescan
          </Button>
          <Button as-child variant="default" size="lg">
            <RouterLink to="/dashboard" data-testid="mcp-dashboard-link">
              Open Dashboard
              <ArrowUpRight :size="16" :stroke-width="1.5" aria-hidden="true" />
            </RouterLink>
          </Button>
        </template>
      </PageHeader>

      <template v-if="surface.kind === 'rows'">
        <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div ref="filterWrap" class="w-72 max-w-full">
            <SearchField v-model="filter" placeholder="Filter servers…" shortcut="⌘F" data-testid="mcp-filter" />
          </div>
          <p class="flex flex-wrap items-center gap-x-4 gap-y-1 text-caption text-ink-subtle">
            <span class="flex items-center gap-1.5">
              <span class="font-mono text-mono text-ink">http</span>
              transport
            </span>
            <span class="flex items-center gap-1.5">
              <span aria-hidden="true">—</span>
              not configured
            </span>
            <span class="flex items-center gap-1.5 text-status-drifted">
              <CircleHelp :size="14" :stroke-width="1.5" aria-hidden="true" />
              Unknown
            </span>
          </p>
        </div>

        <McpSourceWarning
          v-for="warning in surface.warnings"
          :key="`${warning.source.agentId}:${warning.source.sourceId}`"
          :warning="warning"
        />

        <RowHighlight surface-class="rounded-none" class="overflow-hidden rounded-card border border-border bg-surface">
          <div
            v-if="store.isScanning"
            role="status"
            class="flex items-center gap-2 border-b border-border bg-canvas px-5 py-2.5 text-small text-ink-muted"
            data-testid="mcp-scanning"
          >
            <RefreshCw :size="14" :stroke-width="1.5" class="shrink-0" aria-hidden="true" />
            The table below is from the last completed scan.
          </div>

          <div class="overflow-x-auto">
            <table class="w-full table-fixed border-collapse text-base" data-testid="mcp-table">
              <caption class="sr-only">
                MCP servers configured across the selected agents
              </caption>
              <colgroup>
                <col class="w-1/5" />
                <col v-for="column in surface.columns" :key="column.agentId" />
                <col class="w-28" />
              </colgroup>
              <thead>
                <tr class="border-b border-border">
                  <th scope="col" class="px-5 py-3 text-left align-bottom">
                    <span class="text-overline uppercase tracking-overline text-ink-muted">Server</span>
                  </th>
                  <th
                    v-for="column in surface.columns"
                    :key="column.agentId"
                    scope="col"
                    class="px-3 py-3 text-left align-bottom"
                    :data-mcp-column="column.agentId"
                    :title="column.agentName"
                  >
                    <span
                      class="flex items-center gap-1.5 text-caption font-medium uppercase tracking-normal text-ink-muted"
                    >
                      <AgentMark :agent="column.agentId" :size="16" />
                      <span class="whitespace-nowrap" aria-hidden="true">{{ AGENT_SHORT_NAMES[column.agentId] }}</span>
                      <span class="sr-only">{{ column.agentName }}</span>
                    </span>
                    <span
                      v-if="column.kindState === 'unreadable'"
                      class="mt-1 block text-caption font-normal tracking-normal text-status-drifted"
                      data-testid="mcp-column-unreadable"
                    >
                      Unreadable
                    </span>
                    <span
                      v-else-if="column.kindState === 'partial'"
                      class="mt-1 block text-caption font-normal tracking-normal text-status-drifted"
                      data-testid="mcp-column-partial"
                    >
                      Partial
                    </span>
                  </th>
                  <th scope="col" class="px-3 py-3 text-left align-bottom">
                    <span class="text-overline uppercase tracking-overline text-ink-muted">Status</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="row in visibleRows"
                  :key="row.key"
                  data-highlight-row
                  class="cursor-pointer border-t border-border"
                  data-testid="mcp-row"
                  :data-mcp-key="row.key"
                  @click="open(row)"
                >
                  <td class="px-5 py-3 align-top">
                    <RouterLink
                      :to="{ name: 'mcp-detail', params: { name: row.key } }"
                      class="text-base-medium text-ink hover:underline"
                      data-testid="mcp-name"
                      @click.stop
                    >
                      {{ row.name }}
                    </RouterLink>
                    <span class="ds-tabular mt-0.5 block text-caption text-ink-subtle" data-testid="mcp-row-meta">
                      {{ row.presentCount }} of {{ surface.columns.length }} agents
                    </span>
                    <span
                      v-for="problem in row.problems"
                      :key="problem.agentId"
                      class="mt-1.5 block text-caption text-status-broken"
                      data-testid="mcp-row-problem"
                    >
                      {{ problem.agentName }}: {{ problem.message }}
                    </span>
                  </td>
                  <td
                    v-for="cell in row.cells"
                    :key="cell.agentId"
                    class="px-3 py-3 align-top"
                    data-testid="mcp-cell"
                    :data-presence="cell.presence"
                    :data-agent="cell.agentId"
                    :aria-label="cellLabel(cell)"
                  >
                    <span
                      v-if="cell.presence === 'absent'"
                      class="text-ink-subtle"
                      aria-hidden="true"
                      data-testid="mcp-cell-absent"
                    >
                      —
                    </span>
                    <span
                      v-else-if="cell.presence === 'unknown'"
                      class="inline-flex items-center gap-1.5 text-caption font-medium text-status-drifted"
                      data-testid="mcp-cell-unknown"
                    >
                      <CircleHelp :size="14" :stroke-width="1.5" class="shrink-0" aria-hidden="true" />
                      Unknown
                    </span>
                    <template v-else-if="cell.isBroken">
                      <span class="flex items-center gap-1.5 text-caption font-medium text-status-broken">
                        <TriangleAlert :size="14" :stroke-width="1.5" class="shrink-0" aria-hidden="true" />
                        Broken
                      </span>
                      <span class="mt-0.5 block font-mono text-mono text-ink-subtle" data-testid="mcp-cell-transport">
                        {{ cell.transport ?? 'unknown' }}
                      </span>
                    </template>
                    <span v-else class="font-mono text-mono text-ink" data-testid="mcp-cell-transport">
                      {{ cell.transport ?? 'unknown' }}
                    </span>
                  </td>
                  <td class="px-3 py-3 align-middle" data-testid="mcp-row-status">
                    <StatusLabel v-if="row.health === 'broken'" tone="broken" icon="warning">Broken</StatusLabel>
                    <StatusLabel v-else-if="row.health === 'healthy'" tone="neutral" icon="check">Healthy</StatusLabel>
                    <template v-else>
                      <span class="text-ink-subtle" aria-hidden="true">—</span>
                      <span class="sr-only">Status unavailable while a source is unread</span>
                    </template>
                  </td>
                </tr>

                <tr v-if="visibleRows.length === 0" data-testid="mcp-no-match">
                  <td :colspan="surface.columns.length + 2" class="px-5 py-10">
                    <div class="flex flex-col items-center gap-2 text-center">
                      <SearchX :size="24" :stroke-width="1.5" class="text-ink-subtle" aria-hidden="true" />
                      <p class="text-title-3 text-ink">No servers match “{{ filter.trim() }}”.</p>
                      <p class="max-w-sm text-base text-ink-muted">
                        The filter hides rows; every cell still means what it meant before.
                      </p>
                      <Button variant="ghost" size="sm" data-testid="mcp-clear-filter" @click="clearAndFocus">
                        {{ clearLabel }}
                      </Button>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </RowHighlight>
      </template>

      <EmptyState v-else-if="surface.kind === 'no-scan'" data-testid="mcp-no-scan">
        <template #icon>
          <ScanLine :size="24" :stroke-width="1.5" aria-hidden="true" />
        </template>
        <template #title>No scan has finished yet</template>
        <template #description>Nothing has been read yet, so there is nothing to list.</template>
        <template #action>
          <Button variant="secondary" size="sm" data-testid="mcp-rescan" @click="rescan">Rescan</Button>
        </template>
      </EmptyState>

      <EmptyState v-else-if="surface.kind === 'no-agents'" data-testid="mcp-no-agents">
        <template #icon>
          <Users :size="24" :stroke-width="1.5" aria-hidden="true" />
        </template>
        <template #title>No agents are selected</template>
        <template #description>
          Agent Hub reads only the agents you select, so no MCP configuration was looked at.
        </template>
        <template #action>
          <Button as-child variant="secondary" size="sm">
            <RouterLink to="/settings/agents">Settings → Agents</RouterLink>
          </Button>
        </template>
      </EmptyState>

      <div v-else class="flex flex-col gap-4" data-testid="mcp-empty">
        <McpSourceWarning
          v-for="warning in surface.warnings"
          :key="`${warning.source.agentId}:${warning.source.sourceId}`"
          :warning="warning"
        />

        <EmptyState>
          <template #icon>
            <FileSearch :size="24" :stroke-width="1.5" aria-hidden="true" />
          </template>
          <template #title>No MCP servers found</template>
          <template #description>
            <span v-if="surface.sources.length > 0">
              The scan checked these configuration files and found no servers:
            </span>
            <span v-else data-testid="mcp-empty-no-source">
              No MCP configuration file was read, because none of the selected agents are available on this Mac. Launch
              one once, then rescan.
            </span>
          </template>
          <template #action>
            <Button variant="secondary" size="sm" data-testid="mcp-rescan" @click="rescan">Rescan</Button>
          </template>
        </EmptyState>

        <div v-if="surface.sources.length > 0" class="grid gap-3 sm:grid-cols-2">
          <div
            v-for="source in surface.sources"
            :key="`${source.agentId}:${source.sourceId}`"
            class="flex flex-col gap-2 rounded-card border border-border bg-surface-raised px-4 py-3"
            data-testid="mcp-source"
          >
            <span class="text-small text-ink-muted">{{ source.agentName }}</span>
            <code class="font-mono text-mono break-all text-ink-subtle">{{ source.path }}</code>
            <div class="mt-1 self-start">
              <Button
                variant="secondary"
                size="sm"
                data-testid="mcp-source-reveal"
                @click="revealInFinder({ kind: 'source', agentId: source.agentId, sourceId: source.sourceId })"
              >
                <FolderOpen :size="16" :stroke-width="1.5" aria-hidden="true" />
                Reveal in Finder
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </main>
</template>

<script setup lang="ts">
import {
  ArrowUpRight,
  CircleHelp,
  FileSearch,
  FolderOpen,
  RefreshCw,
  ScanLine,
  SearchX,
  TriangleAlert,
  Users,
} from '@lucide/vue'
import { computed, nextTick, ref } from 'vue'
import { RouterLink, useRouter } from 'vue-router'

import { AGENT_SHORT_NAMES } from '../../../shared/agents'
import { revealInFinder } from '../bridge/client'
import McpSourceWarning from '../components/McpSourceWarning/McpSourceWarning.vue'
import AgentMark from '../components/AgentMark/AgentMark.vue'
import Button from '../components/ui/Button/Button.vue'
import EmptyState from '../components/ui/EmptyState/EmptyState.vue'
import PageHeader from '../components/ui/PageHeader/PageHeader.vue'
import Pill from '../components/ui/Pill/Pill.vue'
import RowHighlight from '../components/ui/RowHighlight/RowHighlight.vue'
import SearchField from '../components/ui/SearchField/SearchField.vue'
import StatusLabel from '../components/ui/StatusLabel/StatusLabel.vue'
import { useListKeys } from '../composables/useListKeys'
import { useScanFreshness } from '../composables/useScanFreshness'
import { searchInputIn, useSearchFilter } from '../composables/useSearchFilter'
import type { McpCell, McpRow } from '../derive/mcp'
import { useAppStateStore } from '../stores/app-state'

/**
 * The MCP section's cross-agent table (`docs/product/mcp-ux.md`): one row per
 * trimmed, case-insensitive name and one column per selected agent, in registry
 * order. The screen is read-only, so the only actions are opening a row, Reveal
 * on a source that could not be read, and Rescan; Copy as JSON lives in the
 * drill-down, per agent, because one row can span entries that disagree.
 */
const store = useAppStateStore()
const router = useRouter()
const freshness = useScanFreshness()

const surface = computed(() => store.mcp)

const { filter, query, clearLabel } = useSearchFilter()
const filterWrap = ref<HTMLElement | null>(null)

const visibleRows = computed(() => {
  if (surface.value.kind !== 'rows') return []
  if (query.value === '') return surface.value.rows
  return surface.value.rows.filter((row) => row.name.toLowerCase().includes(query.value))
})

const cellLabel = (cell: McpCell): string =>
  cell.presence === 'present'
    ? `${cell.agentName}: ${cell.transport ?? 'unknown'}`
    : `${cell.agentName}: ${cell.presence}`

const open = (row: McpRow): void => {
  void router.push({ name: 'mcp-detail', params: { name: row.key } })
}

const searchInput = (): HTMLInputElement | null => searchInputIn(filterWrap.value)

const clearFilter = (): void => {
  filter.value = ''
}

const rescan = (): void => {
  void store.startScan()
}

useListKeys({
  searchInput,
  clearFilters: clearFilter,
  hasFilters: () => query.value !== '',
})

const focusFilter = (): void => {
  void nextTick(() => searchInput()?.focus())
}

// The no-match row's clear action keeps the field ready for another query.
const clearAndFocus = (): void => {
  clearFilter()
  focusFilter()
}
</script>
