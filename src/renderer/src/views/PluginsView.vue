<template>
  <main class="flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-canvas" data-testid="plugins">
    <PluginSourceWarnings v-if="warnings.length > 0" :warnings="warnings" />

    <div class="flex min-h-0 flex-1">
      <section
        class="flex w-list-wide max-w-1/2 min-h-0 shrink-0 flex-col border-r border-border bg-surface"
        aria-label="Plugins"
        data-testid="plugins-list"
      >
        <!-- The list column carries the section header: title, count, the
             read-only sentence, search and the agent chips stay put while the
             rows scroll (`docs/product/plugins-ux.md`, Composition). -->
        <div class="shrink-0 px-5 pt-6 pb-3">
          <PageHeader>
            <template #title>
              <span class="flex flex-wrap items-baseline gap-2">
                Plugins
                <span
                  class="ds-tabular inline-flex h-6 items-center rounded-pill bg-canvas px-2.5 text-small text-ink-muted"
                  aria-hidden="true"
                  data-testid="plugins-count"
                >
                  {{ countLabel }}
                </span>
              </span>
            </template>
            <template #breadcrumbs>
              <span>Inventory</span>
              <span class="px-1.5">›</span>
              <span>Plugins</span>
            </template>
            <template #description>
              Plugin bundles from your coding agents. Read-only — Agent Hub never writes one.
            </template>
          </PageHeader>

          <div ref="filterWrap" class="mt-4">
            <SearchField v-model="filter" placeholder="Search plugins…" shortcut="⌘F" data-testid="plugins-filter" />
          </div>

          <!-- The chips narrow the same rows the field searches. Each count is
               taken after the text filter, so a chip never promises a row the
               query hid, and neither filter touches the route. -->
          <div class="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Filter by agent">
            <button
              v-for="entry in facets"
              :key="entry.id"
              type="button"
              class="ds-interactive inline-flex h-6 items-center gap-1.5 rounded-pill px-2.5 text-small font-medium"
              :class="facet === entry.id ? 'bg-accent text-on-accent' : 'bg-canvas text-ink-muted hover:bg-accent-tint'"
              :aria-pressed="facet === entry.id"
              :data-facet="entry.id"
              @click="facet = entry.id"
            >
              {{ entry.label }}
              <span class="ds-tabular">{{ entry.count ?? '—' }}</span>
            </button>
          </div>
        </div>

        <div ref="rowsArea" class="min-h-0 flex-1 overflow-y-auto px-3 pb-3" data-testid="plugins-rows-area">
          <div
            v-if="store.isScanning"
            role="status"
            class="mb-2 flex flex-col gap-2 rounded-row bg-canvas px-3 py-2"
            data-testid="plugins-scanning"
          >
            <p class="text-small text-ink-muted">
              <span class="font-medium text-ink">Scanning…</span>
              the list below is from the last completed scan.
            </p>
            <ProgressBar />
            <span class="truncate font-mono text-mono text-ink-subtle">{{ progressLabel }}</span>
          </div>

          <EmptyState
            v-if="surface.kind === 'no-scan' && !store.isScanning"
            class="mx-1"
            data-testid="plugins-empty-list"
          >
            <template #icon>
              <Box :size="24" :stroke-width="1.5" aria-hidden="true" />
            </template>
            <template #title>No scan yet</template>
            <template #description>Nothing has been read yet. The first scan fills this list in.</template>
            <template #action>
              <Button variant="secondary" size="sm" data-testid="plugins-rescan" @click="rescan">Rescan</Button>
            </template>
          </EmptyState>

          <EmptyState v-else-if="surface.kind === 'no-agents'" class="mx-1" data-testid="plugins-no-agents">
            <template #icon>
              <Box :size="24" :stroke-width="1.5" aria-hidden="true" />
            </template>
            <template #title>No agents are selected</template>
            <template #description
              >Nothing was read. Select at least one agent, and the next scan fills this list in.</template
            >
            <template #action>
              <Button as-child variant="secondary" size="sm">
                <RouterLink to="/settings/agents">Settings → Agents</RouterLink>
              </Button>
            </template>
          </EmptyState>

          <EmptyState
            v-else-if="surface.kind === 'rows' && surface.rows.length === 0 && surface.sources.length === 0"
            class="mx-1"
            data-testid="plugins-empty-list"
          >
            <template #icon>
              <Box :size="24" :stroke-width="1.5" aria-hidden="true" />
            </template>
            <template #title>No plugin folder was read</template>
            <template #description>
              None of the selected agents are available on this Mac. Launch one once, then rescan.
            </template>
            <template #action>
              <Button variant="secondary" size="sm" data-testid="plugins-rescan" @click="rescan">Rescan</Button>
            </template>
          </EmptyState>

          <EmptyState
            v-else-if="surface.kind === 'rows' && surface.rows.length === 0"
            class="mx-1"
            data-testid="plugins-empty-list"
          >
            <template #icon>
              <Box :size="24" :stroke-width="1.5" aria-hidden="true" />
            </template>
            <template #title>No plugins found</template>
            <template #description>
              <span>No plugin bundles were found in the plugin folders the selected agents read on this Mac:</span>
              <span class="mt-2 flex flex-col gap-y-0.5 font-mono text-mono text-ink-subtle">
                <span v-for="folder in folderPaths" :key="folder">{{ folder }}</span>
              </span>
            </template>
            <template #action>
              <Button variant="secondary" size="sm" data-testid="plugins-rescan" @click="rescan">Rescan</Button>
            </template>
          </EmptyState>

          <template v-else-if="surface.kind === 'rows'">
            <div
              v-if="visibleRows.length === 0"
              class="mx-1 flex flex-col items-start gap-2 rounded-row bg-canvas px-3 py-3"
              data-testid="plugins-no-match"
            >
              <p class="text-small text-ink-muted">{{ noMatchCopy }}</p>
              <Button variant="ghost" size="sm" data-testid="plugins-clear-filter" @click="clearNoMatch">
                {{ clearLabel }}
              </Button>
            </div>

            <div v-else class="flex flex-col gap-2" data-testid="plugins-rows">
              <div
                v-for="row in visibleRows"
                :key="row.key"
                class="rounded-card border border-border"
                :class="isSelected(row) ? 'bg-accent-tint' : 'bg-surface'"
                :data-selected="isSelected(row) ? 'true' : undefined"
                data-testid="plugin-row"
                :data-plugin-key="row.key"
              >
                <div class="flex items-start gap-3 p-3">
                  <RouterLink
                    :to="{ name: 'plugin-detail', params: paramsFor(row), query: queryFor(row) }"
                    class="flex min-w-0 flex-1 items-start gap-3 rounded-row"
                    data-testid="plugin-row-link"
                  >
                    <IconTile size="md" tone="neutral" class="mt-0.5">
                      <Box :size="16" :stroke-width="1.5" aria-hidden="true" />
                    </IconTile>

                    <span class="flex min-w-0 flex-1 flex-col">
                      <span class="flex min-w-0 items-baseline gap-2">
                        <span class="truncate text-base-medium text-ink" data-testid="plugin-name">{{ row.name }}</span>
                        <span v-if="row.version !== undefined" class="shrink-0 text-small text-ink-subtle">
                          {{ row.version }}
                        </span>
                        <SkillStatus v-if="row.status === 'broken' || row.status === 'drifted'" :status="row.status" />
                      </span>

                      <ShadowedCaption
                        v-if="row.isShadowed"
                        class="mt-0.5 block text-small text-ink-subtle"
                        :precedence-path="row.precedencePath"
                        data-testid="plugin-row-shadowed"
                      />

                      <span
                        v-if="row.description !== undefined"
                        class="mt-1 line-clamp-2 text-small text-ink-muted"
                        data-testid="plugin-description"
                      >
                        {{ row.description }}
                      </span>

                      <span
                        v-if="row.problem !== undefined"
                        class="mt-1 line-clamp-2 text-small text-ink-muted"
                        data-testid="plugin-problem"
                      >
                        {{ problemCopy(row.problem, 'plugin') }}
                      </span>

                      <span class="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-1">
                        <PluginContents :plugin="row" variant="inline" />
                        <span class="min-w-0 truncate font-mono text-mono text-ink-subtle">{{ row.path }}</span>
                      </span>
                    </span>
                  </RouterLink>

                  <RevealButton
                    label="Reveal"
                    variant="secondary"
                    size="sm"
                    class="shrink-0"
                    :title="`Reveal ${row.name} in Finder`"
                    data-testid="plugin-reveal"
                    :data-plugin-key="row.key"
                    @click="reveal(row)"
                  />
                </div>
              </div>
            </div>
          </template>
        </div>
      </section>

      <section
        class="min-w-0 flex-1 overflow-y-auto bg-canvas p-4"
        tabindex="-1"
        aria-label="Plugin detail"
        data-testid="plugins-detail-pane"
      >
        <RouterView />
      </section>
    </div>
  </main>
</template>

<script setup lang="ts">
import { Box } from '@lucide/vue'
import { computed, nextTick, ref, watch } from 'vue'
import { RouterLink, RouterView, useRoute, useRouter } from 'vue-router'

import { agentRank, type AgentId } from '../../../shared/agents'
import { normaliseResourceName } from '../../../shared/scan'
import { revealInFinder } from '../bridge/client'
import PluginContents from '../components/PluginContents/PluginContents.vue'
import PluginSourceWarnings from '../components/PluginSourceWarnings/PluginSourceWarnings.vue'
import RevealButton from '../components/RevealButton/RevealButton.vue'
import ShadowedCaption from '../components/ShadowedCaption/ShadowedCaption.vue'
import SkillStatus from '../components/SkillStatus/SkillStatus.vue'
import Button from '../components/ui/Button/Button.vue'
import EmptyState from '../components/ui/EmptyState/EmptyState.vue'
import IconTile from '../components/ui/IconTile/IconTile.vue'
import PageHeader from '../components/ui/PageHeader/PageHeader.vue'
import ProgressBar from '../components/ui/ProgressBar/ProgressBar.vue'
import SearchField from '../components/ui/SearchField/SearchField.vue'
import { agentDisplayName } from '../derive/agents'
import { plural } from '../derive/plugin-contents'
import type { PluginRow, PluginWarning } from '../derive/plugins'
import { problemCopy } from '../derive/problem-copy'
import { useAppStateStore } from '../stores/app-state'
import { useListKeys } from '../composables/useListKeys'
import { searchInputIn, useSearchFilter } from '../composables/useSearchFilter'

// The section is one fixed-width list column and a detail pane. The route is
// the selection; the search field and the agent facet are view state, so
// neither can move the route or blank the detail. The list is flat because an
// Installation is the row, not an agent (`docs/product/plugins-ux.md`).
const store = useAppStateStore()
const route = useRoute()
const router = useRouter()

const surface = computed(() => store.plugins)
const rows = computed<readonly PluginRow[]>(() => (surface.value.kind === 'rows' ? surface.value.rows : []))
const warnings = computed<readonly PluginWarning[]>(() => (surface.value.kind === 'rows' ? surface.value.warnings : []))

const facet = ref<'all' | AgentId>('all')
const filterWrap = ref<HTMLElement | null>(null)
const rowsArea = ref<HTMLElement | null>(null)

const { filter, query, clearLabel } = useSearchFilter()

const textRows = computed(() =>
  query.value === ''
    ? rows.value
    : rows.value.filter(
        (row) =>
          row.name.toLowerCase().includes(query.value) ||
          (row.description?.toLowerCase().includes(query.value) ?? false),
      ),
)

const agentNames = computed(() => {
  const names = new Map<AgentId, string>()
  for (const row of rows.value) names.set(row.agentId, row.agentName)
  for (const warning of warnings.value) names.set(warning.agentId, warning.agentName)
  return names
})

const unreadableAgents = computed(
  () => new Set(warnings.value.filter((warning) => warning.reason === 'unreadable').map((warning) => warning.agentId)),
)

const facets = computed(() => {
  const ids = [...agentNames.value.keys()].sort((left, right) => agentRank(left) - agentRank(right))
  return [
    { id: 'all' as const, label: 'All', count: textRows.value.length },
    ...ids.map((id) => ({
      id,
      label: agentNames.value.get(id) ?? id,
      count: unreadableAgents.value.has(id) ? null : textRows.value.filter((row) => row.agentId === id).length,
    })),
  ]
})

const visibleRows = computed(() =>
  facet.value === 'all' ? textRows.value : textRows.value.filter((row) => row.agentId === facet.value),
)

const countLabel = computed(() => plural(rows.value.length, 'plugin', 'plugins'))

const folderPaths = computed(() => {
  if (surface.value.kind !== 'rows') return []
  const paths = surface.value.sources.filter((source) => source.isFolder).map((source) => source.path)
  return [...new Set(paths)]
})

const noMatchCopy = computed(() => {
  if (query.value !== '') return `No plugins match “${filter.value.trim()}”.`
  if (facet.value !== 'all') return `No ${agentNames.value.get(facet.value) ?? facet.value} plugins.`
  return 'No plugins in this scan.'
})

const progressLabel = computed(() => {
  const progress = store.scanProgress
  if (progress === null) return ''
  return `${agentDisplayName(store.state?.adapters ?? [], progress.agentId)} · ${progress.sourceId}`
})

const isSelected = (row: PluginRow): boolean => {
  if (route.name !== 'plugin-detail') return false
  const version = route.params.version
  const source = route.query.source
  return (
    route.params.agent === row.agentId &&
    normaliseResourceName(String(route.params.name)) === normaliseResourceName(row.name) &&
    (typeof version !== 'string' || version === row.version) &&
    (typeof source !== 'string' || source === row.sourceId)
  )
}

const paramsFor = (row: PluginRow) => ({
  agent: row.agentId,
  name: row.name,
  ...(row.version === undefined ? {} : { version: row.version }),
})

const queryFor = (row: PluginRow) => {
  if (surface.value.kind !== 'rows') return undefined
  const hasSharedRoute = surface.value.rows.some(
    (other) =>
      other.key !== row.key &&
      other.agentId === row.agentId &&
      normaliseResourceName(other.name) === normaliseResourceName(row.name),
  )
  return hasSharedRoute ? { source: row.sourceId } : undefined
}

const searchInput = (): HTMLInputElement | null => searchInputIn(filterWrap.value)

const clearFilter = (): void => {
  filter.value = ''
  facet.value = 'all'
  searchInput()?.blur()
}

const clearNoMatch = (): void => {
  if (query.value === '') facet.value = 'all'
  else clearFilter()
  void nextTick(() => searchInput()?.focus())
}

const rescan = (): void => {
  void store.startScan()
}

const reveal = (row: PluginRow): void => {
  void revealInFinder({
    kind: 'installation',
    agentId: row.agentId,
    sourceId: row.sourceId,
    resourceName: row.name,
  })
}

/** A link or a route push can select a row below the fold; bring it into view. */
const revealSelection = (): void => {
  rowsArea.value?.querySelector<HTMLElement>('[data-selected="true"]')?.scrollIntoView({ block: 'center' })
}

watch(
  () => route.fullPath,
  () => void nextTick(revealSelection),
)

const clearSelection = (): void => {
  if (route.name === 'plugin-detail') void router.replace({ name: 'plugins' })
}

useListKeys({
  searchInput,
  clearFilters: clearFilter,
  hasFilters: () => query.value !== '' || facet.value !== 'all',
  clearSelection,
})
</script>
