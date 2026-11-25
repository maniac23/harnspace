<template>
  <div class="flex min-h-0 w-list-wide max-w-1/2 shrink-0 flex-col border-r border-border bg-surface" aria-label="Plugins" data-testid="plugins-list">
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
        <SearchField
          v-model="store.filter"
          placeholder="Search plugins…"
          shortcut="⌘F"
          data-testid="plugins-filter"
        />
      </div>

      <div class="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Filter by agent">
        <button
          v-for="entry in facets"
          :key="entry.agentId"
          type="button"
          class="ds-interactive inline-flex h-6 items-center gap-1.5 rounded-pill px-2.5 text-small font-medium"
          :class="entry.agentId === store.facet ? 'bg-accent text-on-accent' : 'bg-canvas text-ink-muted hover:bg-accent-tint'"
          :aria-pressed="entry.agentId === store.facet"
          :data-facet="entry.agentId"
          @click="store.setFacet(entry.agentId)"
        >
          {{ facetLabel(entry.agentId) }}
          <span class="ds-tabular">{{ entry.count ?? '—' }}</span>
        </button>
      </div>
    </div>

    <div ref="rowsArea" class="min-h-0 flex-1 overflow-y-auto px-3 pb-3" data-testid="plugins-rows-area">
      <div
        v-if="store.facts.scanning === true"
        role="status"
        class="mb-2 flex flex-col gap-2 rounded-row bg-canvas px-3 py-2"
        data-testid="plugins-scanning"
      >
        <p class="text-small text-ink-muted">
          <span class="font-medium text-ink">Scanning…</span>
          the list below is from the last completed scan.
        </p>
        <!-- No shipping indeterminate indicator exists: this is Skills' 2px
             pulsing bar, copied so the state can be judged. A Progress
             component is a recorded gap, not this page's to invent. -->
        <span class="h-0.5 w-full animate-pulse rounded-pill bg-accent" aria-hidden="true" />
        <span class="truncate font-mono text-mono text-ink-subtle">{{ store.facts.progressLabel }}</span>
      </div>

      <EmptyState v-if="empty !== null" class="mx-1" data-testid="plugins-empty-list">
        <template #icon>
          <Box :size="24" :stroke-width="1.5" aria-hidden="true" />
        </template>
        <template #title>{{ empty.title }}</template>
        <template #description>
          <span>{{ empty.description }}</span>
          <span
            v-if="empty.folders !== undefined"
            class="mt-2 flex flex-col gap-y-0.5 font-mono text-mono text-ink-subtle"
          >
            <span v-for="folder in empty.folders" :key="folder">{{ folder }}</span>
          </span>
        </template>
        <template #action>
          <Button v-if="empty.action.to !== undefined" as-child variant="secondary" size="sm">
            <RouterLink :to="empty.action.to">{{ empty.action.label }}</RouterLink>
          </Button>
          <Button v-else variant="secondary" size="sm" :title="RESCAN_TITLE">{{ empty.action.label }}</Button>
        </template>
      </EmptyState>

      <div
        v-else-if="store.visibleRows.length === 0"
        class="mx-1 flex flex-col items-start gap-2 rounded-row bg-canvas px-3 py-3"
        data-testid="plugins-no-match"
      >
        <p class="text-small text-ink-muted">{{ noMatchCopy }}</p>
        <Button variant="ghost" size="sm" data-testid="plugins-clear-filter" @click="clearFilter">
          {{ clearLabel }}
        </Button>
      </div>

      <div v-else class="flex flex-col gap-2" data-testid="plugins-rows">
        <div
          v-for="plugin in store.visibleRows"
          :key="plugin.key"
          class="rounded-card border border-border"
          :class="isSelected(plugin) ? 'bg-accent-tint' : 'bg-surface'"
          :data-selected="isSelected(plugin) ? 'true' : undefined"
          data-testid="plugin-row"
          :data-plugin-key="plugin.key"
        >
          <div class="flex items-start gap-3 p-3">
            <RouterLink
              :to="{ name: 'plugin', params: paramsFor(plugin) }"
              class="flex min-w-0 flex-1 items-start gap-3 rounded-row"
              data-testid="plugin-row-link"
            >
              <IconTile size="md" tone="neutral" class="mt-0.5">
                <Box :size="16" :stroke-width="1.5" aria-hidden="true" />
              </IconTile>

              <span class="flex min-w-0 flex-1 flex-col">
                <span class="flex min-w-0 items-baseline gap-2">
                  <span class="truncate text-base-medium text-ink" data-testid="plugin-name">{{ plugin.name }}</span>
                  <span v-if="plugin.version !== undefined" class="shrink-0 text-small text-ink-subtle">
                    {{ plugin.version }}
                  </span>
                  <StatusChip
                    v-if="plugin.status === 'broken' || plugin.status === 'drifted'"
                    :status="plugin.status"
                  />
                </span>

                <span v-if="plugin.isShadowed === true" class="mt-0.5 text-small text-ink-subtle">
                  Not loaded — a later source holds this name
                </span>

                <span
                  v-if="plugin.description !== undefined"
                  class="mt-1 line-clamp-2 text-small text-ink-muted"
                  data-testid="plugin-description"
                >
                  {{ plugin.description }}
                </span>

                <span
                  v-if="plugin.problem !== undefined"
                  class="mt-1 line-clamp-2 text-small text-ink-muted"
                  data-testid="plugin-problem"
                >
                  {{ problemCopy(plugin.problem, 'plugin') }}
                </span>

                <span class="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  <PluginContents :plugin="plugin" variant="inline" />
                  <span class="min-w-0 truncate font-mono text-mono text-ink-subtle">{{ plugin.path }}</span>
                </span>
              </span>
            </RouterLink>

            <Button
              variant="secondary"
              size="sm"
              class="shrink-0"
              :title="REVEAL_TITLE"
              data-testid="plugin-reveal"
              :data-plugin-key="plugin.key"
            >
              Reveal
            </Button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { Box } from '@lucide/vue'
import { computed, nextTick, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'

import Button from '@/components/ui/Button/Button.vue'
import EmptyState from '@/components/ui/EmptyState/EmptyState.vue'
import IconTile from '@/components/ui/IconTile/IconTile.vue'
import PageHeader from '@/components/ui/PageHeader/PageHeader.vue'
import SearchField from '@/components/ui/SearchField/SearchField.vue'
import { problemCopy } from '@/derive/problem-copy'

import { REVEAL_TITLE, RESCAN_TITLE } from '../shared/no-ops'
import StatusChip from '../shared/StatusChip.vue'
import PluginContents from './PluginContents.vue'
import { AGENT_NAMES, plural, type PluginFixture } from './fixtures'
import { usePluginsPrototypeStore } from './store'

/**
 * The list column: the page header, the search field, the source chips, then
 * the rows or the one block that explains why there are none. It is the
 * section's fixed width; the rows scroll and the header does not.
 *
 * A row is a card whose icon and text are the link, with Reveal beside it as a
 * button: a link cannot contain another control, and Reveal is an action on the
 * folder rather than a second destination.
 */
const store = usePluginsPrototypeStore()
const route = useRoute()

const empty = computed(() => store.empty)
const filterWrap = ref<HTMLElement | null>(null)
const rowsArea = ref<HTMLElement | null>(null)

const countLabel = computed(() => plural(store.pluginCount, 'plugin', 'plugins'))

const facets = computed(() => store.facetCounts)

const facetLabel = (agentId: string): string => (agentId === 'all' ? 'All' : AGENT_NAMES[agentId as keyof typeof AGENT_NAMES] ?? agentId)

const paramsFor = (plugin: PluginFixture) => ({
  agent: plugin.agentId,
  name: plugin.name,
  ...(plugin.version === undefined ? {} : { version: plugin.version }),
})

const isSelected = (plugin: PluginFixture): boolean => {
  const agent = route.params.agent
  const name = route.params.name
  const version = route.params.version
  return (
    agent === plugin.agentId &&
    name === plugin.name &&
    (typeof version !== 'string' || version === plugin.version)
  )
}

const noMatchCopy = computed(() => {
  if (store.filter.trim() !== '') return `No plugins match “${store.filter.trim()}”.`
  if (store.facet !== 'all') return `No ${AGENT_NAMES[store.facet]} plugins.`
  return 'No plugins in this scan.'
})

const clearLabel = computed(() => (store.filter.trim() !== '' ? 'Clear the filter' : 'Show all'))

const clearFilter = (): void => {
  if (store.filter.trim() !== '') store.clearFilter()
  else store.setFacet('all')
  // The field is the one place that is still there after the rows return.
  void nextTick(() => filterWrap.value?.querySelector<HTMLInputElement>('input')?.focus())
}

/** A state or a row click can select a row below the fold; bring it into view. */
const revealSelection = (): void => {
  rowsArea.value?.querySelector<HTMLElement>('[data-selected="true"]')?.scrollIntoView({ block: 'center' })
}

watch(
  () => route.fullPath,
  () => void nextTick(revealSelection),
)
</script>
