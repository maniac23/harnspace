<template>
  <article
    v-if="plugin !== undefined"
    class="flex min-h-full flex-col rounded-card border border-border bg-surface p-5"
    data-testid="plugin-detail"
  >
    <header class="flex gap-4">
      <IconTile size="lg" tone="neutral">
        <Box :size="28" :stroke-width="1.5" aria-hidden="true" />
      </IconTile>

      <div class="min-w-0 flex-1">
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0">
            <h2 class="truncate text-title-1 text-ink" data-testid="plugin-detail-name">{{ plugin.name }}</h2>
            <p v-if="plugin.version !== undefined" class="mt-0.5 text-small text-ink-subtle">{{ plugin.version }}</p>
            <ShadowedCaption
              v-if="plugin.isShadowed"
              class="mt-1 block text-small text-ink-subtle"
              :precedence-path="plugin.precedencePath"
              data-testid="plugin-shadowed-caption"
            />
          </div>
          <SkillStatus v-if="plugin.status === 'broken' || plugin.status === 'drifted'" :status="plugin.status" />
        </div>

        <p
          v-if="plugin.description !== undefined"
          class="mt-3 max-w-prose break-words text-body text-ink-muted"
          data-testid="plugin-detail-description"
        >
          {{ plugin.description }}
        </p>
      </div>
    </header>

    <PluginContents :plugin="plugin" variant="chips" class="mt-4" />

    <div class="my-5 border-t border-border" />

    <div
      v-if="plugin.problem !== undefined"
      class="mb-5 flex gap-2 rounded-row border border-border border-l-2 border-l-status-broken bg-surface p-2 px-3"
      data-testid="plugin-broken-notice"
    >
      <TriangleAlert :size="14" :stroke-width="1.5" class="mt-px shrink-0 text-status-broken" aria-hidden="true" />
      <p class="text-small text-ink-muted">
        <strong class="text-base-medium text-ink">Broken.</strong>
        {{ problemCopy(plugin.problem, 'plugin') }}
      </p>
    </div>

    <section class="flex flex-col gap-3" aria-labelledby="plugin-details-label">
      <h3 id="plugin-details-label" class="text-title-3 text-ink">Plugin details</h3>
      <dl class="flex flex-col gap-2 text-body">
        <div class="flex gap-6">
          <dt class="w-40 shrink-0 text-ink-muted">Source</dt>
          <dd class="m-0 flex min-w-0 items-center gap-2 text-ink" data-testid="plugin-source">
            <AgentMark :agent="plugin.agentId" :size="14" />
            {{ plugin.agentName }}
          </dd>
        </div>

        <div class="flex gap-6">
          <dt class="w-40 shrink-0 text-ink-muted">Path</dt>
          <dd class="m-0 flex min-w-0 items-start gap-1.5">
            <span class="min-w-0 break-words font-mono text-mono text-ink-subtle" data-testid="plugin-detail-path">
              {{ plugin.path }}
            </span>
            <RevealButton
              is-icon-only
              variant="ghost"
              size="sm"
              class="shrink-0"
              :accessible-name="`Reveal ${plugin.name} in Finder`"
              data-testid="plugin-detail-reveal"
              @click="reveal"
            />
          </dd>
        </div>

        <div v-if="plugin.modifiedAt !== undefined" class="flex gap-6">
          <dt class="w-40 shrink-0 text-ink-muted">Last modified</dt>
          <dd class="m-0 text-ink" data-testid="plugin-last-modified">{{ formatScanDate(plugin.modifiedAt) }}</dd>
        </div>

        <div v-if="plugin.version !== undefined" class="flex gap-6">
          <dt class="w-40 shrink-0 text-ink-muted">Version</dt>
          <dd class="m-0 text-ink">{{ plugin.version }}</dd>
        </div>
      </dl>
    </section>

    <section
      v-if="hasPreview"
      class="mt-6 flex flex-col gap-3"
      aria-labelledby="plugin-preview-label"
      data-testid="plugin-preview-section"
    >
      <div class="flex items-center justify-between gap-3">
        <h3 id="plugin-preview-label" class="text-title-3 text-ink">Content preview</h3>

        <div class="inline-flex rounded-pill bg-canvas p-0.5" role="group" aria-label="Content preview">
          <button
            v-for="tab in PREVIEW_TABS"
            :key="tab.id"
            type="button"
            class="ds-interactive h-6 rounded-pill px-3 text-small font-medium"
            :class="tab.id === previewTab ? 'bg-accent text-on-accent' : 'text-ink-muted hover:text-ink'"
            :aria-pressed="tab.id === previewTab"
            :data-preview="tab.id"
            @click="previewTab = tab.id"
          >
            {{ tab.label }}
          </button>
        </div>
      </div>

      <div class="overflow-hidden rounded-row border border-border bg-canvas p-3" data-testid="plugin-preview">
        <div v-for="(line, index) in previewLines" :key="index" class="flex gap-3">
          <span class="ds-tabular w-5 shrink-0 text-right font-mono text-mono text-ink-subtle" aria-hidden="true">
            {{ index + 1 }}
          </span>
          <span class="min-w-0 whitespace-pre-wrap break-words font-mono text-mono text-ink">{{ line }}</span>
        </div>
      </div>
    </section>

    <p v-else-if="plugin.detail === 'summary'" class="mt-6 text-small text-ink-subtle">
      This agent reads only a name and a location; there is no manifest to preview.
    </p>
  </article>

  <div
    v-else-if="isStale"
    class="flex min-h-full flex-col rounded-card border border-border bg-surface p-5"
    data-testid="plugin-stale"
  >
    <div class="flex flex-1 flex-col items-center justify-center gap-3 text-center">
      <IconTile size="lg" tone="neutral">
        <TriangleAlert :size="28" :stroke-width="1.5" class="text-status-broken" aria-hidden="true" />
      </IconTile>
      <p class="text-title-3 font-medium text-ink-muted">No longer in the last scan</p>
      <p class="max-w-sm text-small text-ink-subtle">
        {{ staleName }} was open, but the scan that finished did not find it. The list shows what that scan did find.
      </p>
      <Button variant="secondary" size="sm" data-testid="plugin-stale-clear" @click="clearSelection">
        Clear selection
      </Button>
    </div>
  </div>

  <PluginsPlaceholderView v-else />
</template>

<script setup lang="ts">
import { Box, TriangleAlert } from '@lucide/vue'
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { normaliseResourceName } from '../../../shared/scan'
import { revealInFinder } from '../bridge/client'
import AgentMark from '../components/AgentMark/AgentMark.vue'
import PluginContents from '../components/PluginContents/PluginContents.vue'
import RevealButton from '../components/RevealButton/RevealButton.vue'
import ShadowedCaption from '../components/ShadowedCaption/ShadowedCaption.vue'
import SkillStatus from '../components/SkillStatus/SkillStatus.vue'
import Button from '../components/ui/Button/Button.vue'
import IconTile from '../components/ui/IconTile/IconTile.vue'
import { manifestLines, overviewLines } from '../derive/plugin-contents'
import { formatScanDate } from '../derive/format'
import type { PluginRow } from '../derive/plugins'
import { problemCopy } from '../derive/problem-copy'
import { useAppStateStore } from '../stores/app-state'
import PluginsPlaceholderView from './PluginsPlaceholderView.vue'

// The route is the selection. The detail is read from the same scan the list
// used, so a filter that hides the row cannot blank the pane, and the preview is
// a projection of the manifest's three fields rather than its text
// (`docs/product/plugins-ux.md`, Detail pane).
const store = useAppStateStore()
const route = useRoute()
const router = useRouter()

type PreviewTab = 'overview' | 'manifest'

const PREVIEW_TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'manifest', label: 'plugin.json' },
] as const satisfies readonly { readonly id: PreviewTab; readonly label: string }[]

const previewTab = ref<PreviewTab>('overview')

const agentId = computed(() => (typeof route.params.agent === 'string' ? route.params.agent : null))
const pluginName = computed(() => (typeof route.params.name === 'string' ? route.params.name : null))
const requestedVersion = computed(() => (typeof route.params.version === 'string' ? route.params.version : undefined))
const requestedSource = computed(() => (typeof route.query.source === 'string' ? route.query.source : undefined))

const plugin = computed<PluginRow | undefined>(() => {
  if (route.name !== 'plugin-detail' || agentId.value === null || pluginName.value === null) return undefined
  if (store.plugins.kind !== 'rows') return undefined

  const name = normaliseResourceName(pluginName.value)
  return store.plugins.rows.find(
    (row) =>
      row.agentId === agentId.value &&
      normaliseResourceName(row.name) === name &&
      (requestedVersion.value === undefined || row.version === requestedVersion.value) &&
      (requestedSource.value === undefined || row.sourceId === requestedSource.value),
  )
})

const isStale = computed(
  () => route.name === 'plugin-detail' && store.plugins.kind === 'rows' && plugin.value === undefined,
)

const staleName = computed(() => pluginName.value ?? 'That plugin')

/** The scan carries the bundle only when it read the manifest, so its absence is unknown, not empty. */
const hasPreview = computed(
  () => plugin.value !== undefined && plugin.value.detail === 'full' && plugin.value.contents !== undefined,
)

const previewLines = computed(() => {
  const current = plugin.value
  if (current === undefined) return []
  return previewTab.value === 'manifest' ? manifestLines(current) : overviewLines(current)
})

const reveal = (): void => {
  const current = plugin.value
  if (current === undefined) return
  void revealInFinder({
    kind: 'installation',
    agentId: current.agentId,
    sourceId: current.sourceId,
    resourceName: current.name,
  })
}

const clearSelection = (): void => {
  void router.replace({ name: 'plugins' })
}

watch(
  () => route.fullPath,
  () => {
    previewTab.value = 'overview'
  },
)
</script>
