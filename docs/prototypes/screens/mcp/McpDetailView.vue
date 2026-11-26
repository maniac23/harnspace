<template>
  <div v-if="store.empty !== null" class="min-h-0 flex-1 overflow-y-auto" data-testid="mcp-detail-empty">
    <div class="mx-auto flex w-full max-w-4xl flex-col gap-5 px-8 pt-6 pb-12">
      <RouterLink
        :to="{ name: 'mcp' }"
        class="self-start text-small text-accent-strong hover:underline"
        @click.prevent="back"
      >
        ‹ All servers
      </RouterLink>

      <PageHeader title="MCP servers">
        <template #breadcrumbs>
          <span>Inventory</span>
          <span class="px-1.5">›</span>
          <span>MCP servers</span>
        </template>
        <template #description>No scan has finished yet.</template>
      </PageHeader>

      <EmptyState>
        <template #icon>
          <Network :size="20" :stroke-width="1.5" aria-hidden="true" />
        </template>
        <template #title>Nothing to drill into</template>
        <template #description>
          No server entry exists until a scan completes. Rescan from the sidebar, then open a row.
        </template>
        <template #action>
          <Button variant="secondary" size="sm" @click="back">Back to MCP servers</Button>
        </template>
      </EmptyState>
    </div>
  </div>

  <NotFoundView v-else-if="detail === undefined" back-to="/mcp" back-label="Back to MCP servers" />

  <div v-else class="min-h-0 flex-1 overflow-y-auto" data-testid="mcp-detail-scroll">
    <div class="mx-auto flex w-full max-w-4xl flex-col gap-5 px-8 pt-6 pb-12">
      <RouterLink
        :to="{ name: 'mcp' }"
        class="self-start text-small text-accent-strong hover:underline"
        data-testid="mcp-back"
        @click.prevent="back"
      >
        ‹ All servers
      </RouterLink>

      <PageHeader :title="detail.name">
        <template #breadcrumbs>
          <span>Inventory</span>
          <span class="px-1.5">›</span>
          <span>MCP servers</span>
          <span class="px-1.5">›</span>
          <span class="font-mono">{{ detail.key }}</span>
        </template>
        <template #description>
          <span class="block">
            {{ detail.entries.length }} of {{ detail.total }} agents configure this name ·
            <span class="font-mono">{{ detail.key }}</span>
          </span>
          <span class="mt-1 block" data-testid="mcp-detail-lede">{{ detail.lede }}</span>
        </template>
      </PageHeader>

      <section
        v-for="entry in detail.entries"
        :key="entry.agentId"
        class="overflow-hidden rounded-card border border-border bg-surface"
        :data-mcp-entry="entry.agentId"
        data-testid="mcp-entry"
      >
        <div class="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border px-5 py-3">
          <AgentGlyph :agent="entry.agentId" :size="16" class="text-ink-muted" />
          <h2 class="text-base-medium text-ink" data-testid="mcp-entry-agent">{{ entry.agentName }}</h2>
          <span class="font-mono text-mono text-ink" data-testid="mcp-entry-transport">{{ entry.transport }}</span>
          <span class="text-caption text-ink-subtle">{{ enablementCopy(entry.enablement) }}</span>
          <span class="flex-1" />
          <Button variant="ghost" size="sm" :title="REVEAL_TITLE" data-testid="mcp-reveal">Reveal</Button>
          <Button
            variant="secondary"
            size="sm"
            :title="copyTitle"
            data-testid="mcp-copy"
            :data-agent="entry.agentId"
            @click="copy(entry.agentId)"
          >
            Copy as JSON
          </Button>
        </div>

        <div
          v-if="feedbackFor(entry.agentId) !== null"
          role="status"
          class="flex items-start gap-2 border-b border-border px-5 py-2 text-small"
          :class="feedbackFor(entry.agentId) === 'failure' ? 'text-status-broken' : 'text-accent-strong'"
          data-testid="mcp-copy-feedback"
        >
          <TriangleAlert
            v-if="feedbackFor(entry.agentId) === 'failure'"
            :size="14"
            :stroke-width="1.5"
            class="mt-0.5 shrink-0"
            aria-hidden="true"
          />
          <Check v-else :size="14" :stroke-width="1.5" class="mt-0.5 shrink-0" aria-hidden="true" />
          <span>
            {{
              feedbackFor(entry.agentId) === 'failure'
                ? 'Copy failed — nothing was written to the clipboard.'
                : 'Copied — values masked'
            }}
          </span>
        </div>

        <div
          v-if="entry.problem !== undefined"
          class="mx-5 mt-4 flex gap-3 border border-border border-l-2 border-l-status-broken bg-surface px-4 py-3"
          data-testid="mcp-entry-problem"
        >
          <TriangleAlert
            :size="14"
            :stroke-width="1.5"
            class="mt-px shrink-0 text-status-broken"
            aria-hidden="true"
          />
          <p class="text-small text-ink-muted">
            <span class="text-base-medium text-ink">Broken.</span>
            {{ entry.problem }}
          </p>
        </div>

        <!-- F-09: the copy affordance says what it copies and what stays hidden,
             in the panel where the mask is visible rather than in a tooltip. -->
        <p
          v-if="entry.hasMasked"
          class="flex items-start gap-2 px-5 pt-3 text-caption text-ink-subtle"
          data-testid="mcp-mask-note"
        >
          <EyeOff :size="14" :stroke-width="1.5" class="mt-0.5 shrink-0" aria-hidden="true" />
          <span>Environment and header values are hidden; arguments and URLs are shown. Copy keeps them hidden.</span>
        </p>

        <dl class="flex flex-col gap-y-1.5 px-5 py-4" data-testid="mcp-fields">
          <div v-for="field in entry.fields" :key="field.label" class="flex gap-5">
            <dt class="w-56 shrink-0 font-mono text-mono text-ink-subtle">{{ field.label }}</dt>
            <dd class="min-w-0 break-words font-mono text-mono text-ink">
              {{ field.value }}
              <span v-if="field.isMasked === true" class="ml-2 font-sans text-caption text-ink-subtle">hidden</span>
            </dd>
          </div>
        </dl>

        <details open class="border-t border-border">
          <summary
            class="cursor-pointer px-5 py-3 text-caption tracking-overline text-ink-subtle uppercase"
            data-testid="mcp-snippet-summary"
          >
            JSON snippet
          </summary>
          <p
            class="flex items-start gap-2 px-5 pb-3 text-caption text-ink-subtle"
            data-testid="mcp-snippet-note"
          >
            <Info :size="14" :stroke-width="1.5" class="mt-0.5 shrink-0" aria-hidden="true" />
            <span>
              Agent Hub’s normalised view, not a file to paste;
              <span class="font-mono">envFile</span> contents are not read.
            </span>
          </p>
          <pre
            class="overflow-x-auto px-5 pb-5 font-mono text-mono text-ink"
            data-testid="mcp-snippet"
          >{{ entry.snippet }}</pre>
        </details>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { Check, EyeOff, Info, Network, TriangleAlert } from '@lucide/vue'
import { computed } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import type { AgentId } from '../../../../src/shared/agents'
import Button from '@/components/ui/Button/Button.vue'
import EmptyState from '@/components/ui/EmptyState/EmptyState.vue'
import PageHeader from '@/components/ui/PageHeader/PageHeader.vue'

import AgentGlyph from '../shared/AgentGlyph.vue'
import { REVEAL_TITLE } from '../shared/no-ops'
import NotFoundView from '../shared/NotFoundView.vue'
import { useMcpPrototypeStore } from './store'
import { enablementCopy } from './views'

/**
 * One MCP name's drill-down: a panel per present agent, in registry order,
 * with that agent's own field labels. The rows and panels share one presence
 * rule and one field order (`views.ts`), so the page cannot describe an entry
 * the table did not.
 *
 * Copy is drawn locally: the button and the note say the values are masked, and
 * a failure is reported inline instead of leaving the panel silent (F-09).
 */
const store = useMcpPrototypeStore()
const route = useRoute()
const router = useRouter()

const key = computed(() => String(route.params.name ?? ''))
const detail = computed(() => store.detailFor(key.value))

const copyTitle =
  'Copy this agent’s entry with values masked — environment and header values stay hidden in the clipboard.'

const feedbackFor = (agentId: AgentId): 'success' | 'failure' | null => {
  const current = store.copyFeedback
  if (current === null || current.name !== key.value || current.agentId !== agentId) return null
  return current.kind
}

const copy = (agentId: AgentId): void => {
  // The failure state is a scenario in the bar; every other copy succeeds.
  store.setCopyFeedback(key.value, agentId, store.copyFails ? 'failure' : 'success')
}

const back = (): void => {
  store.clearCopyFeedback()
  // The empty drill-down belongs to the no-scan state; returning must not leave
  // the bar claiming a detail that no longer exists.
  if (store.empty !== null) store.select('no-scan')
  void router.replace({ name: 'mcp' })
}
</script>
