<template>
  <div class="min-h-0 flex-1 overflow-y-auto" data-testid="mcp-scroll">
    <div class="mx-auto flex w-full max-w-6xl flex-col gap-5 px-8 pt-8 pb-12">
      <PageHeader title="MCP servers">
        <template #breadcrumbs>
          <span>Inventory</span>
          <span class="px-1.5">›</span>
          <span>MCP servers</span>
        </template>
        <template #description>
          Every MCP server name any selected agent configures, and how each one reaches it. A name is a label, not an
          identity.
        </template>
      </PageHeader>

      <template v-if="empty !== null">
        <EmptyState data-testid="mcp-empty">
          <template #icon>
            <Network :size="20" :stroke-width="1.5" aria-hidden="true" />
          </template>
          <template #title>{{ empty.title }}</template>
          <template #description>
            <span>{{ empty.description }}</span>
            <span
              v-if="empty.sources === true"
              class="mt-2 flex flex-col gap-y-0.5 font-mono text-mono text-ink-subtle"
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
        <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div class="w-72 max-w-full shrink-0">
            <SearchField
              v-model="store.filter"
              placeholder="Filter servers…"
              shortcut="⌘F"
              data-testid="mcp-filter"
            />
          </div>
          <p class="text-small text-ink-subtle">
            A transport means present; <span class="text-ink-muted">—</span> means absent;
            <span class="text-ink-muted">Unknown</span> means that agent’s source was not read.
          </p>
        </div>

        <!-- No spinner or skeleton: a scan of this size is quick, and the old
             result is the honest thing to keep on screen while it runs. -->
        <p
          v-if="store.scanning"
          role="status"
          class="rounded-row border border-border bg-surface px-4 py-2.5 text-small text-ink-muted"
          data-testid="mcp-scanning"
        >
          <span class="font-medium text-ink">Scanning…</span> the table below is from the last completed scan.
        </p>

        <!-- Persistent, not a toast: an unreadable column must not read as
             "this agent has none of these". One strip names the source. -->
        <Notice v-if="warning !== null" tone="warning" data-testid="mcp-source-warning">
          {{ warningCopy }}
          <template #action>
            <Button variant="secondary" size="sm" :title="REVEAL_TITLE">Reveal in Finder</Button>
          </template>
        </Notice>

        <div class="overflow-hidden rounded-card border border-border bg-surface">
          <table class="w-full table-fixed border-collapse text-base" data-testid="mcp-table">
            <caption class="sr-only">
              MCP servers by agent: a transport is present, an em dash is absent, Unknown is an unread source.
            </caption>
            <colgroup>
              <col class="w-1/4" />
              <col v-for="agent in AGENTS" :key="agent.id" />
            </colgroup>
            <thead>
              <tr>
                <th
                  scope="col"
                  class="border-b border-border px-5 py-3 text-left align-bottom text-caption font-medium tracking-overline text-ink-muted uppercase"
                >
                  Server
                </th>
                <th
                  v-for="agent in AGENTS"
                  :key="agent.id"
                  scope="col"
                  class="border-b border-border px-4 py-3 text-left align-bottom"
                  :data-mcp-column="agent.id"
                >
                  <span class="flex items-center gap-1.5 text-caption font-medium tracking-overline text-ink-muted uppercase">
                    <AgentGlyph :agent="agent.id" />
                    {{ agent.name }}
                  </span>
                  <span
                    v-if="columnNote(agent.id) !== null"
                    class="mt-1 block text-caption font-normal tracking-normal text-status-drifted normal-case"
                  >
                    {{ columnNote(agent.id) }}
                  </span>
                </th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="row in store.visibleRows"
                :key="row.key"
                class="cursor-pointer border-t border-border transition-colors hover:bg-accent-tint"
                data-testid="mcp-row"
                :data-mcp-key="row.key"
                @click="open(row)"
              >
                <td class="px-5 py-3.5 align-top">
                  <RouterLink
                    :to="{ name: 'mcp-detail', params: { name: row.key } }"
                    class="text-base-medium text-ink hover:underline"
                    data-testid="mcp-name"
                    :data-mcp-key="row.key"
                    @click.stop
                  >
                    {{ row.name }}
                  </RouterLink>
                  <span class="ds-tabular mt-0.5 block text-caption text-ink-subtle">
                    {{ row.presentCount }} of {{ AGENTS.length }} agents
                  </span>
                  <span
                    v-for="problem in row.problems"
                    :key="problem.agentId"
                    class="mt-2 block text-caption text-status-broken"
                    data-testid="mcp-row-problem"
                  >
                    {{ problem.agentName }}: {{ problem.message }}
                  </span>
                </td>
                <td
                  v-for="cell in row.cells"
                  :key="cell.agentId"
                  class="px-4 py-3.5 align-top"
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
                    class="block text-caption font-medium text-ink-subtle"
                    data-testid="mcp-cell-unknown"
                  >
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
              </tr>

              <tr v-if="store.visibleRows.length === 0" data-testid="mcp-no-match">
                <td :colspan="AGENTS.length + 1" class="px-5 py-10">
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
        </div>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import { Network, SearchX, TriangleAlert } from '@lucide/vue'
import { computed, nextTick } from 'vue'
import { RouterLink, useRouter } from 'vue-router'

import Button from '@/components/ui/Button/Button.vue'
import EmptyState from '@/components/ui/EmptyState/EmptyState.vue'
import Notice from '@/components/ui/Notice/Notice.vue'
import PageHeader from '@/components/ui/PageHeader/PageHeader.vue'
import SearchField from '@/components/ui/SearchField/SearchField.vue'

import AgentGlyph from '../shared/AgentGlyph.vue'
import { REVEAL_TITLE, RESCAN_TITLE } from '../shared/no-ops'
import type { AgentId } from '../../../../src/shared/agents'
import { AGENTS } from './fixtures'
import { useMcpPrototypeStore } from './store'
import type { McpCellView, McpRowView } from './views'

/**
 * The MCP table: one row per normalised name, one column per selected agent.
 * A transport means present, a dash means absent, and Unknown means that
 * agent's source could not be read. A name is a link; the rest of the row is a
 * mouse convenience, not a second control.
 *
 * The filter is this issue's addition (acceptance: filtering hides rows without
 * changing what a cell means), so it sits beside the table rather than in a
 * toolbar. The source strip is the one thing above the table: one strip for the
 * whole column, never a mark repeated in every row.
 */
const store = useMcpPrototypeStore()
const router = useRouter()

const empty = computed(() => store.empty)
const warning = computed(() => store.warning)

const warningCopy = computed(() => {
  const current = warning.value
  if (current === null) return ''
  const condition = current.reason === 'unreadable' ? 'could not be read' : 'was only partly read'
  const consequence =
    current.reason === 'unreadable' ? 'so that column is unknown rather than empty.' : 'so that column is incomplete rather than empty.'
  return `${current.agentName}’s MCP configuration ${condition}, ${consequence}`
})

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
