<template>
  <main class="flex min-h-screen flex-col bg-canvas" data-testid="plugins">
    <header
      class="flex h-(--ah-size-toolbar) shrink-0 items-center gap-(--ah-space-5) border-b border-border px-(--ah-space-6)"
    >
      <h1 class="text-title-3 text-text">Plugins</h1>
      <span class="flex-1" />
      <p class="text-small text-text-subtle" data-testid="plugins-freshness">{{ freshness }}</p>
      <RouterLink
        to="/dashboard"
        class="text-base-medium text-accent-strong hover:underline"
        data-testid="plugins-dashboard-link"
      >
        Dashboard
      </RouterLink>
    </header>

    <div class="mx-auto flex w-full max-w-5xl flex-col gap-(--ah-space-6) px-(--ah-space-9) py-(--ah-space-9)">
      <template v-if="surface.kind === 'groups'">
        <p class="max-w-3xl text-body text-text-muted">
          Every plugin each agent has on this Mac, with where it lives. This screen is read-only: Agent Hub never
          enables, disables or writes a plugin.
        </p>

        <div ref="groupsRoot" class="flex flex-col gap-(--ah-space-5)" data-testid="plugin-groups">
          <section
            v-for="group in surface.groups"
            :key="group.agentId"
            class="overflow-hidden rounded-lg border border-border bg-surface transition-colors"
            :class="{
              'bg-accent-tint': emphasizedAgent === group.agentId,
              'border-l-status-broken': group.kindState === 'unreadable',
            }"
            data-testid="plugin-group"
            :data-plugin-agent="group.agentId"
          >
            <div class="flex items-baseline gap-(--ah-space-4) px-(--ah-space-6) pt-(--ah-space-5) pb-(--ah-space-4)">
              <h2 class="text-title-3 text-text" data-testid="plugin-group-name">{{ group.agentName }}</h2>
              <span class="text-small tabular-nums text-text-subtle" data-testid="plugin-group-count">
                {{ group.count }} {{ group.count === 1 ? 'plugin' : 'plugins' }}
              </span>
              <span v-if="group.kindState === 'unreadable'" class="text-caption text-status-broken">Unreadable</span>
              <span v-else-if="group.kindState === 'partial'" class="text-caption text-status-drifted">Partial</span>
            </div>

            <div
              v-if="group.kindState === 'unreadable'"
              class="mx-(--ah-space-6) mb-(--ah-space-4) flex items-center gap-(--ah-space-3) border-l border-status-broken bg-surface-raised px-(--ah-space-4) py-(--ah-space-3) text-small text-text-muted"
              data-testid="plugin-group-unreadable"
            >
              <TriangleAlert class="size-(--ah-type-caption-size) shrink-0 text-status-broken" aria-hidden="true" />
              <span v-if="group.rows.length === 0">
                Could not read this agent’s plugin source. That kind is unknown, not empty.
              </span>
              <span v-else> Could not read one of this agent’s plugin sources, so this list may be incomplete. </span>
              <span class="flex-1" />
              <Button
                v-if="failedSourceId(group) !== undefined"
                variant="secondary"
                size="sm"
                data-testid="plugin-group-reveal"
                @click="revealFailedSource(group)"
              >
                Reveal in Finder
              </Button>
            </div>

            <p
              v-else-if="group.kindState === 'partial'"
              class="mx-(--ah-space-6) mb-(--ah-space-4) text-small text-text-muted"
              data-testid="plugin-group-partial"
            >
              Only part of this agent’s plugin source was read, so this list may be incomplete.
            </p>

            <ul v-if="group.rows.length > 0" class="px-(--ah-space-6) pb-(--ah-space-5)">
              <li
                v-for="row in group.rows"
                :key="row.key"
                class="flex flex-col gap-(--ah-space-2) border-t border-border py-(--ah-space-4) first:border-t-0"
                data-testid="plugin-row"
                :data-plugin-name="row.name"
              >
                <div class="flex items-baseline gap-(--ah-space-4)">
                  <span class="min-w-0 truncate text-base-medium text-text" data-testid="plugin-name">
                    {{ row.name }}
                  </span>
                  <span
                    v-if="row.version !== undefined"
                    class="shrink-0 text-small text-text-subtle"
                    data-testid="plugin-version"
                  >
                    {{ row.version }}
                  </span>
                  <span
                    v-if="row.isShadowed"
                    class="shrink-0 text-caption text-text-subtle"
                    data-testid="plugin-caption-shadowed"
                  >
                    Not loaded — a later source holds this name
                  </span>
                  <span class="flex-1" />
                  <SkillStatus v-if="row.status !== 'detected'" :status="row.status" />
                  <Button variant="ghost" size="sm" data-testid="plugin-reveal" @click="reveal(row)"> Reveal </Button>
                </div>

                <p
                  v-if="row.description !== undefined"
                  class="max-w-prose text-small text-text-muted"
                  data-testid="plugin-description"
                >
                  {{ row.description }}
                </p>

                <p v-if="row.problem !== undefined" class="text-small text-text-muted" data-testid="plugin-problem">
                  <span class="text-status-broken">Broken.</span>
                  {{ problemCopy(row.problem, 'plugin') }}
                </p>

                <code class="block font-mono text-mono break-all text-text-subtle" data-testid="plugin-path">
                  {{ row.path }}
                </code>
              </li>
            </ul>
          </section>
        </div>
      </template>

      <div
        v-else-if="surface.kind === 'no-scan'"
        class="flex flex-col items-start gap-(--ah-space-4)"
        data-testid="plugins-no-scan"
      >
        <p class="text-small text-text-muted">No scan has finished yet, so there is nothing to list.</p>
        <Button variant="outline" size="sm" data-testid="plugins-rescan" @click="rescan">Rescan</Button>
      </div>

      <div
        v-else-if="surface.kind === 'no-agents'"
        class="flex flex-col gap-(--ah-space-3)"
        data-testid="plugins-no-agents"
      >
        <h2 class="text-title-3 text-text">No agents are selected</h2>
        <p class="max-w-3xl text-small text-text-muted">
          Agent Hub reads only the agents you select, so nothing was looked at. Select at least one agent in Settings →
          Agents.
        </p>
      </div>

      <div v-else class="flex flex-col gap-(--ah-space-5)" data-testid="plugins-empty">
        <div class="flex flex-col gap-(--ah-space-3)">
          <h2 class="text-title-3 text-text">No plugins found</h2>
          <p v-if="surface.sources.length > 0" class="max-w-3xl text-small text-text-muted">
            No plugins were found in the plugin folders the selected agents read on this Mac:
          </p>
          <p v-else class="max-w-3xl text-small text-text-muted" data-testid="plugins-empty-no-source">
            No plugin folder was read, because none of the selected agents are available on this Mac. Launch one once,
            then rescan.
          </p>
        </div>

        <div class="flex flex-col gap-(--ah-space-4)">
          <div
            v-for="source in surface.sources"
            :key="`${source.agentId}:${source.sourceId}`"
            class="flex flex-col gap-(--ah-space-2) rounded-lg border border-border bg-surface-raised p-(--ah-space-5)"
            data-testid="plugin-source"
          >
            <span class="text-small text-text-muted">{{ source.agentName }}</span>
            <code class="font-mono text-mono break-all text-text-subtle">{{ source.path }}</code>
            <div class="mt-(--ah-space-2) self-start">
              <Button
                variant="secondary"
                size="sm"
                data-testid="plugin-source-reveal"
                @click="revealSource(source.agentId, source.sourceId)"
              >
                Reveal in Finder
              </Button>
            </div>
          </div>
        </div>

        <Button variant="outline" size="sm" class="self-start" data-testid="plugins-rescan" @click="rescan">
          Rescan
        </Button>
      </div>
    </div>
  </main>
</template>

<script setup lang="ts">
import { TriangleAlert } from '@lucide/vue'
import { computed, nextTick, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'

import type { AgentId } from '../../../shared/agents'
import { revealInFinder } from '../bridge/client'
import SkillStatus from '../components/SkillStatus/SkillStatus.vue'
import Button from '../components/ui/Button/Button.vue'
import { useHighlight } from '../composables/useHighlight'
import { useScanFreshness } from '../composables/useScanFreshness'
import type { PluginGroup, PluginRow } from '../derive/plugins'
import { problemCopy } from '../derive/problem-copy'
import { useAppStateStore } from '../stores/app-state'

/**
 * The read-only plugin inventory (`docs/product/scope.md`, Plugins): one group
 * per agent, the manifest's name, version and description where the adapter
 * reports full detail, the location, and Reveal. OpenCode's JS/TS modules are
 * summary detail, so they appear by name and location rather than being
 * omitted; an unreadable source degrades its own group and leaves the others.
 *
 * There is no enable, disable, install or remove action here — every button is
 * Reveal or Rescan — and the Dashboard's attention link lands on the group it
 * names, where it is scrolled into view and emphasised once.
 */
const store = useAppStateStore()
const route = useRoute()
const freshness = useScanFreshness()

const surface = computed(() => store.plugins)

const rescan = (): void => {
  void store.startScan()
}

const revealSource = (agentId: AgentId, sourceId: string): void => {
  void revealInFinder({ kind: 'source', agentId, sourceId })
}

const reveal = (row: PluginRow): void => {
  void revealInFinder({
    kind: 'installation',
    agentId: row.agentId,
    sourceId: row.sourceId,
    resourceName: row.name,
  })
}

/**
 * The link's `?source=` names the Installation that raised the condition, so it
 * is the best hint when a degraded group offers Reveal. It is trusted only when
 * it really is one of this agent's plugin sources; otherwise the scan's own
 * problem matching decides, and the button is hidden if neither knows.
 */
const namedSourceId = (agentId: AgentId): string | undefined => {
  const requested = route.query.source
  if (typeof requested !== 'string') return undefined

  const descriptor = store.state?.adapters.find((adapter) => adapter.agentId === agentId)
  return descriptor?.sources.some((source) => source.kind === 'plugin' && source.id === requested)
    ? requested
    : undefined
}

const failedSourceId = (group: PluginGroup): string | undefined =>
  namedSourceId(group.agentId) ?? group.unreadableSourceId

const revealFailedSource = (group: PluginGroup): void => {
  const sourceId = failedSourceId(group)
  if (sourceId !== undefined) revealSource(group.agentId, sourceId)
}

// The query names the group an attention row came from; it is evidence, not
// state, so it scrolls once and fades rather than filtering the inventory.
const groupsRoot = ref<HTMLElement | null>(null)
const { highlighted: emphasizedAgent, highlight } = useHighlight()

const emphasizeGroup = async (): Promise<void> => {
  const agentId = route.query.agent
  if (typeof agentId !== 'string') return
  if (surface.value.kind !== 'groups') return

  const named = surface.value.groups.find((group) => group.agentId === agentId)
  if (named === undefined) return

  await nextTick()
  const group = groupsRoot.value?.querySelector<HTMLElement>(`[data-plugin-agent="${named.agentId}"]`) ?? null
  highlight(named.agentId, group)
}

watch(() => [route.query.agent, surface.value.kind], emphasizeGroup, { immediate: true })
</script>
