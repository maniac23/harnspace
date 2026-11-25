<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <div class="min-h-0 flex-1 overflow-y-auto" data-scroller>
      <div class="px-8 pt-8 pb-12">
        <PageHeader title="Plugins">
          <template #breadcrumbs>
            <span>Inventory</span>
            <span class="px-1.5">›</span>
            <span>Plugins</span>
          </template>
          <template #description>
            Every plugin bundle the selected agents have, and what ships inside it. Read-only: Agent Hub never
            enables, disables or writes a plugin.
          </template>
        </PageHeader>

        <div class="mt-2 flex flex-col gap-6">
          <div
            v-if="facts.scanning === true"
            role="status"
            class="flex flex-col gap-2 rounded-card border border-border bg-surface px-4 py-3"
            data-testid="plugins-scanning"
          >
            <p class="text-small text-ink-muted">
              <span class="font-medium text-ink">Scanning…</span>
              the list below is from the last completed scan.
            </p>
            <div class="flex items-center gap-3">
              <!-- No shipping indeterminate indicator exists: this is the
                   Dashboard's and Skills' 2px pulsing bar, copied so the state
                   can be judged. A Progress component is a recorded gap. -->
              <span class="h-0.5 flex-1 animate-pulse rounded-pill bg-accent" aria-hidden="true" />
              <span class="shrink-0 font-mono text-mono text-ink-subtle">{{ facts.progressLabel }}</span>
            </div>
          </div>

          <EmptyState v-if="empty !== null" data-testid="plugins-empty">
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

          <div v-else ref="groupsRoot" class="flex flex-col gap-6" data-testid="plugin-groups">
            <section v-for="group in groups" :key="group.agentId" :data-plugin-agent="group.agentId">
              <div class="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <h2 class="text-title-3 text-ink">{{ group.agentName }}</h2>
                <span class="text-small text-ink-subtle">{{ countLabel(group) }}</span>
                <span class="text-small text-ink-subtle" aria-hidden="true">·</span>
                <span class="truncate font-mono text-mono text-ink-subtle">{{ group.sourcePath }}</span>
              </div>

              <div
                class="mt-2 overflow-hidden rounded-card border border-border"
                :class="highlighted === group.agentId ? 'bg-accent-tint' : 'bg-surface'"
              >
                <div
                  v-if="group.warning !== null"
                  class="flex items-center gap-2 px-5 py-2.5"
                  :class="group.rows.length > 0 ? 'border-b border-border' : ''"
                  data-testid="plugin-group-warning"
                >
                  <TriangleAlert
                    :size="14"
                    :stroke-width="1.5"
                    class="shrink-0"
                    :class="group.warning.tone === 'broken' ? 'text-status-broken' : 'text-status-drifted'"
                    aria-hidden="true"
                  />
                  <p class="min-w-0 flex-1 text-small text-ink-muted">
                    <strong class="font-medium text-ink">{{ group.warning.title }}</strong>
                    {{ group.warning.sentence }}
                  </p>
                  <Button variant="secondary" size="sm" class="shrink-0" :title="REVEAL_TITLE">Reveal in Finder</Button>
                </div>

                <ul v-if="group.rows.length > 0">
                  <li
                    v-for="row in group.rows"
                    :key="row.key"
                    class="border-t border-border first:border-t-0"
                    data-testid="plugin-row"
                    :data-plugin-key="row.key"
                  >
                    <div class="flex gap-3 px-5 py-3.5">
                      <IconTile size="md" tone="neutral" class="mt-0.5">
                        <Box :size="16" :stroke-width="1.5" aria-hidden="true" />
                      </IconTile>

                      <div class="flex min-w-0 flex-1 flex-col gap-1">
                        <div class="flex min-w-0 items-baseline gap-2">
                          <span class="truncate text-base-medium text-ink" data-testid="plugin-name">{{ row.name }}</span>
                          <span v-if="row.version !== undefined" class="shrink-0 text-small text-ink-subtle">
                            {{ row.version }}
                          </span>
                          <span v-if="row.isShadowed === true" class="shrink-0 text-small text-ink-subtle">
                            Not loaded — a later source holds this name
                          </span>
                          <span class="ml-auto flex shrink-0 items-center gap-2">
                            <StatusChip
                              v-if="row.status === 'broken' || row.status === 'drifted'"
                              :status="row.status"
                            />
                            <Button
                              variant="ghost"
                              size="sm"
                              :title="REVEAL_TITLE"
                              data-testid="plugin-reveal"
                              :data-plugin-key="row.key"
                            >
                              Reveal
                            </Button>
                          </span>
                        </div>

                        <p v-if="row.description !== undefined" class="text-small text-ink-muted">
                          {{ row.description }}
                        </p>

                        <p
                          v-if="row.problem !== undefined"
                          class="text-small text-ink-muted"
                          data-testid="plugin-problem"
                        >
                          {{ problemCopy(row.problem, 'plugin') }}
                        </p>

                        <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                          <span class="text-small text-ink-muted" data-testid="plugin-contents">
                            {{ contentsLabel(row, group.pluginDetail) }}
                          </span>
                          <span class="truncate font-mono text-mono text-ink-subtle">{{ row.path }}</span>
                        </div>
                      </div>
                    </div>
                  </li>
                </ul>
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { Box, TriangleAlert } from '@lucide/vue'
import { computed, nextTick, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'

import Button from '@/components/ui/Button/Button.vue'
import EmptyState from '@/components/ui/EmptyState/EmptyState.vue'
import IconTile from '@/components/ui/IconTile/IconTile.vue'
import PageHeader from '@/components/ui/PageHeader/PageHeader.vue'
import { useHighlight } from '@/composables/useHighlight'
import { problemCopy } from '@/derive/problem-copy'

import { REVEAL_TITLE, RESCAN_TITLE } from '../shared/no-ops'
import StatusChip from '../shared/StatusChip.vue'
import { contentsLabel, plural } from './fixtures'
import { usePluginsPrototypeStore, type VisiblePluginGroup } from './store'

/**
 * The Plugins screen: one group per agent, one row per bundle. The row carries
 * the manifest name and version, the description, what ships inside the bundle,
 * and the path; the group carries the source it was found in. There is no
 * detail route and no write — Reveal is the only action on a row.
 *
 * The Broken state draws the two absences side by side: a manifest that could
 * not be read is Broken and its contents are unknown; a readable manifest with
 * nothing inside is Detected and says it is empty.
 */
const store = usePluginsPrototypeStore()
const route = useRoute()

const facts = computed(() => store.facts)
const groups = computed(() => store.groups)
const empty = computed(() => facts.value.empty ?? null)

const countLabel = (group: VisiblePluginGroup): string => {
  if (group.sourceState === 'unreadable') return 'Unknown'
  const label = plural(group.count, 'plugin', 'plugins')
  return group.sourceState === 'partial' ? `${label}, maybe more` : label
}

/**
 * The Dashboard links to `/plugins?agent=<id>&source=<id>`; the query is
 * evidence, not state, so the named group is emphasised once and then fades
 * rather than filtering the inventory.
 */
const groupsRoot = ref<HTMLElement | null>(null)
const { highlighted, highlight } = useHighlight()

const emphasizeGroup = async (): Promise<void> => {
  const agentId = route.query.agent
  if (typeof agentId !== 'string') return

  const group = groups.value.find((candidate) => candidate.agentId === agentId)
  if (group === undefined) return

  // `source` is trusted only when it is one of the agent's plugin sources;
  // otherwise the agent alone decides, as the shipping view does.
  const sourceId = route.query.source
  if (typeof sourceId === 'string' && !group.sourceIds.includes(sourceId)) return

  await nextTick()
  const element =
    [...(groupsRoot.value?.querySelectorAll<HTMLElement>('[data-plugin-agent]') ?? [])].find(
      (candidate) => candidate.dataset.pluginAgent === agentId,
    ) ?? null
  if (element !== null) highlight(agentId, element)
}

watch(() => route.query.agent, emphasizeGroup, { immediate: true })
</script>
