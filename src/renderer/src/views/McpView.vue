<template>
  <main class="flex min-h-screen flex-col bg-canvas" data-testid="mcp">
    <header
      class="flex h-(--ah-size-toolbar) shrink-0 items-center gap-(--ah-space-5) border-b border-border px-(--ah-space-6)"
    >
      <h1 class="text-title-3 text-text">MCP servers</h1>
      <span class="flex-1" />
      <p class="text-small text-text-subtle" data-testid="mcp-freshness">{{ freshness }}</p>
      <RouterLink
        to="/dashboard"
        class="text-base-medium text-accent-strong hover:underline"
        data-testid="mcp-dashboard-link"
      >
        Dashboard
      </RouterLink>
    </header>

    <div class="mx-auto flex w-full max-w-6xl flex-col gap-(--ah-space-5) px-(--ah-space-9) py-(--ah-space-9)">
      <template v-if="surface.kind === 'rows'">
        <p class="max-w-3xl text-body text-text-muted">
          Every MCP server name any selected agent configures, with how each one reaches it. A name is a label, not an
          identity: Agent Hub does not prove two entries reach the same server.
        </p>

        <McpSourceWarning
          v-for="warning in surface.warnings"
          :key="`${warning.source.agentId}:${warning.source.sourceId}`"
          :warning="warning"
        />

        <RowHighlight surface-class="rounded-none" class="overflow-hidden rounded-lg border border-border bg-surface">
          <table class="w-full border-collapse text-base" data-testid="mcp-table">
            <thead>
              <tr>
                <th class="w-1/4 px-(--ah-space-5) py-(--ah-space-3) pb-(--ah-space-4) text-left align-bottom">
                  <span class="text-caption font-medium uppercase tracking-overline text-text-muted">Server</span>
                </th>
                <th
                  v-for="column in surface.columns"
                  :key="column.agentId"
                  class="px-(--ah-space-4) py-(--ah-space-3) pb-(--ah-space-4) text-left align-bottom"
                  :data-mcp-column="column.agentId"
                >
                  <span class="text-caption font-medium uppercase tracking-overline text-text-muted">
                    {{ column.agentName }}
                  </span>
                  <span
                    v-if="column.kindState === 'unreadable'"
                    class="mt-(--ah-space-1) block text-caption font-normal tracking-normal text-status-drifted"
                    data-testid="mcp-column-unreadable"
                  >
                    Unreadable
                  </span>
                  <span
                    v-else-if="column.kindState === 'partial'"
                    class="mt-(--ah-space-1) block text-caption font-normal tracking-normal text-status-drifted"
                    data-testid="mcp-column-partial"
                  >
                    Partial
                  </span>
                </th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="row in surface.rows"
                :key="row.key"
                data-highlight-row
                class="cursor-pointer border-t border-border"
                data-testid="mcp-row"
                :data-mcp-key="row.key"
                @click="open(row)"
              >
                <td class="px-(--ah-space-5) py-(--ah-space-4) align-top">
                  <RouterLink
                    :to="{ name: 'mcp-detail', params: { name: row.key } }"
                    class="text-base-medium text-text hover:underline"
                    data-testid="mcp-name"
                    @click.stop
                  >
                    {{ row.name }}
                  </RouterLink>
                  <span class="mt-(--ah-space-1) block text-caption text-text-subtle" data-testid="mcp-row-meta">
                    {{ row.presentCount }} of {{ surface.columns.length }} agents
                  </span>
                  <span
                    v-for="problem in row.problems"
                    :key="problem.agentId"
                    class="mt-(--ah-space-2) block text-caption text-status-broken"
                    data-testid="mcp-row-problem"
                  >
                    {{ problem.agentName }}: {{ problem.message }}
                  </span>
                </td>
                <td
                  v-for="cell in row.cells"
                  :key="cell.agentId"
                  class="px-(--ah-space-4) py-(--ah-space-4) align-top"
                  data-testid="mcp-cell"
                  :data-presence="cell.presence"
                  :data-agent="cell.agentId"
                  :aria-label="`${cell.agentName}: ${cell.presence}`"
                >
                  <span
                    v-if="cell.presence === 'absent'"
                    class="text-text-subtle"
                    aria-hidden="true"
                    data-testid="mcp-cell-absent"
                  >
                    —
                  </span>
                  <template v-else-if="cell.presence === 'unknown'">
                    <span class="block text-caption font-medium text-text-subtle" data-testid="mcp-cell-unknown">
                      Unknown
                    </span>
                    <span class="mt-(--ah-space-1) block text-caption text-text-subtle">Could not read</span>
                  </template>
                  <template v-else-if="cell.isBroken">
                    <span class="flex items-center gap-(--ah-space-2) text-caption font-medium text-status-broken">
                      <TriangleAlert class="size-(--ah-type-caption-size) shrink-0" aria-hidden="true" />
                      Broken
                    </span>
                    <span
                      class="mt-(--ah-space-1) block font-mono text-mono text-text-subtle"
                      data-testid="mcp-cell-transport"
                    >
                      {{ cell.transport ?? 'unknown' }}
                    </span>
                  </template>
                  <span v-else class="font-mono text-mono text-text" data-testid="mcp-cell-transport">
                    {{ cell.transport ?? 'unknown' }}
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </RowHighlight>
      </template>

      <div
        v-else-if="surface.kind === 'no-scan'"
        class="flex flex-col items-start gap-(--ah-space-4)"
        data-testid="mcp-no-scan"
      >
        <p class="text-small text-text-muted">No scan has finished yet, so there is nothing to list.</p>
        <Button variant="outline" size="sm" data-testid="mcp-rescan" @click="rescan">Rescan</Button>
      </div>

      <div
        v-else-if="surface.kind === 'no-agents'"
        class="flex flex-col gap-(--ah-space-3)"
        data-testid="mcp-no-agents"
      >
        <h2 class="text-title-3 text-text">No agents are selected</h2>
        <p class="max-w-3xl text-small text-text-muted">
          Agent Hub reads only the agents you select, so no MCP configuration was looked at. Select at least one agent
          in Settings → Agents.
        </p>
      </div>

      <div v-else class="flex flex-col gap-(--ah-space-5)" data-testid="mcp-empty">
        <div class="flex flex-col gap-(--ah-space-4)">
          <McpSourceWarning
            v-for="warning in surface.warnings"
            :key="`${warning.source.agentId}:${warning.source.sourceId}`"
            :warning="warning"
          />

          <h2 class="text-title-3 text-text">No MCP servers found</h2>
          <p v-if="surface.sources.length > 0" class="max-w-3xl text-small text-text-muted">
            The scan checked these configuration files and found no servers:
          </p>
          <p v-else class="max-w-3xl text-small text-text-muted" data-testid="mcp-empty-no-source">
            No MCP configuration file was read, because none of the selected agents are available on this Mac. Launch
            one once, then rescan.
          </p>
        </div>

        <div v-if="surface.sources.length > 0" class="flex flex-col gap-(--ah-space-4)">
          <div
            v-for="source in surface.sources"
            :key="`${source.agentId}:${source.sourceId}`"
            class="flex flex-col gap-(--ah-space-2) rounded-lg border border-border bg-surface-raised p-(--ah-space-5)"
            data-testid="mcp-source"
          >
            <span class="text-small text-text-muted">{{ source.agentName }}</span>
            <code class="font-mono text-mono break-all text-text-subtle">{{ source.path }}</code>
            <div class="mt-(--ah-space-2) self-start">
              <Button
                variant="secondary"
                size="sm"
                data-testid="mcp-source-reveal"
                @click="revealInFinder({ kind: 'source', agentId: source.agentId, sourceId: source.sourceId })"
              >
                Reveal in Finder
              </Button>
            </div>
          </div>
        </div>

        <Button variant="outline" size="sm" class="self-start" data-testid="mcp-rescan" @click="rescan">Rescan</Button>
      </div>
    </div>
  </main>
</template>

<script setup lang="ts">
import { TriangleAlert } from '@lucide/vue'
import { computed } from 'vue'
import { RouterLink, useRouter } from 'vue-router'

import { revealInFinder } from '../bridge/client'
import McpSourceWarning from '../components/McpSourceWarning/McpSourceWarning.vue'
import Button from '../components/ui/Button/Button.vue'
import RowHighlight from '../components/ui/RowHighlight/RowHighlight.vue'
import { useScanFreshness } from '../composables/useScanFreshness'
import type { McpRow } from '../derive/mcp'
import { useAppStateStore } from '../stores/app-state'

/**
 * The MCP section's cross-agent table (`docs/product/mcp-ux.md`): one row per
 * trimmed, case-insensitive name and one column per selected agent. The screen
 * is read-only, so the only actions are opening a row, Reveal on a source that
 * could not be read, and Rescan; Copy as JSON lives in the drill-down, per
 * agent, because one row can span entries that disagree.
 */
const store = useAppStateStore()
const router = useRouter()
const freshness = useScanFreshness()

const surface = computed(() => store.mcp)

const open = (row: McpRow): void => {
  void router.push({ name: 'mcp-detail', params: { name: row.key } })
}

const rescan = (): void => {
  void store.startScan()
}
</script>
