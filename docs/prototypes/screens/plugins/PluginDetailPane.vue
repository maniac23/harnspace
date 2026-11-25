<template>
  <div class="flex min-h-full flex-col rounded-card border border-border bg-surface p-6">
    <template v-if="plugin !== undefined">
      <header class="flex gap-4">
        <IconTile size="lg" tone="neutral">
          <Box :size="28" :stroke-width="1.5" aria-hidden="true" />
        </IconTile>

        <div class="min-w-0 flex-1">
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <h2 class="truncate text-title-1 text-ink" data-testid="plugin-detail-name">{{ plugin.name }}</h2>
              <p v-if="plugin.version !== undefined" class="mt-0.5 text-small text-ink-subtle">
                {{ plugin.version }}
              </p>
              <p v-if="plugin.isShadowed === true" class="mt-1 text-small text-ink-subtle">
                Not loaded — a later source holds this name
              </p>
            </div>
            <StatusChip v-if="plugin.status === 'broken' || plugin.status === 'drifted'" :status="plugin.status" />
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
        <dl class="grid grid-cols-[8rem_1fr] gap-x-4 gap-y-2 text-body">
          <dt class="text-ink-muted">Source</dt>
          <dd class="m-0 flex items-center gap-2 text-ink">
            <AgentGlyph :agent="plugin.agentId" :size="14" />
            {{ AGENT_NAMES[plugin.agentId] }}
          </dd>

          <dt class="text-ink-muted">Path</dt>
          <dd class="m-0 flex min-w-0 items-start gap-1.5">
            <span class="min-w-0 break-words font-mono text-mono text-ink-subtle" data-testid="plugin-detail-path">
              {{ plugin.path }}
            </span>
            <Button
              variant="ghost"
              size="sm"
              class="shrink-0"
              :title="REVEAL_TITLE"
              :aria-label="`Reveal ${plugin.name} in Finder`"
              data-testid="plugin-detail-reveal"
            >
              <ExternalLink :size="14" :stroke-width="1.5" aria-hidden="true" />
            </Button>
          </dd>

          <dt class="text-ink-muted">Last modified</dt>
          <dd class="m-0 text-ink">{{ plugin.lastModified }}</dd>

          <template v-if="plugin.version !== undefined">
            <dt class="text-ink-muted">Version</dt>
            <dd class="m-0 text-ink">{{ plugin.version }}</dd>
          </template>
        </dl>
      </section>

      <section v-if="plugin.manifest !== undefined" class="mt-6 flex flex-col gap-3" aria-labelledby="plugin-preview-label">
        <div class="flex items-center justify-between gap-3">
          <h3 id="plugin-preview-label" class="text-title-3 text-ink">Content preview</h3>

          <div class="inline-flex rounded-pill bg-canvas p-0.5" role="group" aria-label="Content preview">
            <button
              v-for="tab in PREVIEW_TABS"
              :key="tab.id"
              type="button"
              class="ds-interactive h-6 rounded-pill px-3 text-small font-medium"
              :class="tab.id === preview ? 'bg-accent text-on-accent' : 'text-ink-muted hover:text-ink'"
              :aria-pressed="tab.id === preview"
              :data-preview="tab.id"
              @click="preview = tab.id"
            >
              {{ tab.label }}
            </button>
          </div>
        </div>

        <div class="overflow-hidden rounded-row border border-border bg-canvas p-3" data-testid="plugin-preview">
          <div v-for="(line, index) in previewLines" :key="index" class="flex gap-3">
            <span class="w-5 shrink-0 text-right font-mono text-mono text-ink-subtle" aria-hidden="true">
              {{ index + 1 }}
            </span>
            <span class="min-w-0 whitespace-pre-wrap break-words font-mono text-mono text-ink">{{ line }}</span>
          </div>
        </div>
      </section>

      <p v-else-if="plugin.pluginDetail === 'summary'" class="mt-6 text-small text-ink-subtle">
        This agent reads only a name and a location; there is no manifest to preview.
      </p>
    </template>

    <template v-else-if="isStale">
      <div class="flex flex-1 flex-col items-center justify-center gap-3 text-center" data-testid="plugin-stale">
        <IconTile size="lg" tone="neutral">
          <TriangleAlert :size="28" :stroke-width="1.5" class="text-status-broken" aria-hidden="true" />
        </IconTile>
        <p class="text-title-3 font-medium text-ink-muted">No longer in the last scan</p>
        <p class="max-w-sm text-small text-ink-subtle">
          {{ staleName }} was open, but the scan that finished did not find it. The list shows what that scan did find.
        </p>
        <Button variant="secondary" size="sm" @click="clearSelection">Clear selection</Button>
      </div>
    </template>

    <div v-else class="flex flex-1 flex-col items-center justify-center gap-3 text-center" data-testid="plugin-placeholder">
      <IconTile size="lg" tone="neutral">
        <Box :size="28" :stroke-width="1.5" aria-hidden="true" />
      </IconTile>
      <p class="text-title-3 font-medium text-ink-muted">No plugin selected</p>
      <p class="max-w-sm text-small text-ink-subtle">
        Choose a plugin from the list to see its manifest and what it contains.
      </p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { Box, ExternalLink, TriangleAlert } from '@lucide/vue'
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import Button from '@/components/ui/Button/Button.vue'
import IconTile from '@/components/ui/IconTile/IconTile.vue'
import { problemCopy } from '@/derive/problem-copy'

import AgentGlyph from '../shared/AgentGlyph.vue'
import StatusChip from '../shared/StatusChip.vue'
import { REVEAL_TITLE } from '../shared/no-ops'
import PluginContents from './PluginContents.vue'
import { AGENT_NAMES, manifestLines, overviewLines } from './fixtures'
import { usePluginsPrototypeStore } from './store'

/**
 * The plugin detail: the bundle's identity, its description, what it contains,
 * the source and path, and a raw manifest preview. It deliberately has no
 * Healthy chip and no `⋯`: a plugin has no health summary of its own and no
 * action beyond Reveal.
 *
 * The detail is this prototype's ask. The existing docs give plugins no
 * drill-down, so the route, the contents, the modified date and the manifest
 * preview are all recorded gaps rather than shipped facts.
 */
const store = usePluginsPrototypeStore()
const route = useRoute()
const router = useRouter()

const PREVIEW_TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'manifest', label: 'plugin.json' },
] as const

type PreviewTab = (typeof PREVIEW_TABS)[number]['id']

const preview = ref<PreviewTab>('overview')

const agentId = computed(() => (typeof route.params.agent === 'string' ? route.params.agent : null))
const pluginName = computed(() => (typeof route.params.name === 'string' ? route.params.name : null))
const pluginVersion = computed(() => (typeof route.params.version === 'string' ? route.params.version : undefined))

const plugin = computed(() => {
  if (route.name !== 'plugin' || agentId.value === null || pluginName.value === null) return undefined
  return store.pluginBy(agentId.value, pluginName.value, pluginVersion.value)
})

const isStale = computed(() => route.name === 'plugin' && plugin.value === undefined)
const staleName = computed(() => pluginName.value ?? 'That plugin')

const previewLines = computed(() => {
  const current = plugin.value
  if (current === undefined) return []
  return preview.value === 'manifest' ? manifestLines(current) : overviewLines(current)
})

const clearSelection = (): void => {
  store.markNothingSelected()
  void router.replace({ name: 'plugins' })
}

watch(
  () => route.fullPath,
  () => {
    preview.value = 'overview'
  },
)
</script>
