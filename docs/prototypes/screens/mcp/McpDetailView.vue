<template>
  <div v-if="store.empty !== null" class="min-h-0 flex-1 overflow-y-auto" data-testid="mcp-detail-empty">
    <div class="mx-auto flex w-full max-w-6xl flex-col gap-4 px-8 pt-6 pb-12">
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
    <div class="mx-auto flex w-full max-w-6xl flex-col gap-4 px-8 pt-6 pb-12">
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
          <span class="block text-small text-ink-subtle">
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
        <header class="flex flex-wrap items-start justify-between gap-3 bg-canvas px-5 py-3.5">
          <div class="flex min-w-0 items-start gap-3">
            <span class="grid size-8 shrink-0 place-items-center rounded-row border border-border bg-surface text-ink-muted">
              <McpAgentMark :agent="entry.agentId" :size="20" />
            </span>
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
                <h2 class="text-base-medium text-ink" data-testid="mcp-entry-agent">{{ entry.agentName }}</h2>
                <StatusChip :status="entry.problem !== undefined ? 'broken' : 'healthy'" />
              </div>
              <div class="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-small text-ink-muted">
                <span class="font-mono text-mono" data-testid="mcp-entry-transport">{{ entry.transport }}</span>
                <span aria-hidden="true">·</span>
                <span>{{ enablementCopy(entry.enablement) }}</span>
              </div>
            </div>
          </div>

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
        </header>

        <div class="flex min-w-0 items-center gap-2 border-b border-border px-5 py-2">
          <span class="shrink-0 text-caption text-ink-subtle">Source</span>
          <span
            class="min-w-0 flex-1 truncate font-mono text-mono text-ink-subtle"
            :title="entry.sourcePath"
            data-testid="mcp-source-path"
          >
            {{ entry.sourcePath }}
          </span>
          <Button
            variant="ghost"
            size="sm"
            class="shrink-0"
            :title="REVEAL_TITLE"
            :aria-label="`Reveal ${entry.agentName}’s source in Finder`"
            data-testid="mcp-reveal"
          >
            <ExternalLink :size="14" :stroke-width="1.5" aria-hidden="true" />
            Reveal
          </Button>
        </div>

        <div
          v-if="feedbackFor(entry.agentId) !== null"
          role="status"
          class="flex items-center gap-2 border-b border-border px-5 py-2 text-small"
          :class="
            feedbackFor(entry.agentId) === 'failure'
              ? 'bg-status-broken-tint text-status-broken'
              : 'bg-accent-tint text-accent-strong'
          "
          data-testid="mcp-copy-feedback"
        >
          <TriangleAlert
            v-if="feedbackFor(entry.agentId) === 'failure'"
            :size="14"
            :stroke-width="1.5"
            class="shrink-0"
            aria-hidden="true"
          />
          <Check v-else :size="14" :stroke-width="1.5" class="shrink-0" aria-hidden="true" />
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
          class="flex items-center gap-2 border-b border-l-2 border-b-border border-l-status-broken bg-status-broken-tint px-5 py-2.5"
          data-testid="mcp-entry-problem"
        >
          <TriangleAlert
            :size="14"
            :stroke-width="1.5"
            class="shrink-0 text-status-broken"
            aria-hidden="true"
          />
          <p class="text-small text-ink-muted">{{ entry.problemDetail ?? entry.problem }}</p>
        </div>

        <!-- F-09: the copy affordance says what it copies and what stays hidden,
             in the panel where the mask is visible rather than in a tooltip. -->
        <p
          v-if="entry.hasMasked"
          class="flex items-center gap-2 px-5 pt-3 text-caption text-ink-subtle"
          data-testid="mcp-mask-note"
        >
          <EyeOff :size="14" :stroke-width="1.5" class="shrink-0" aria-hidden="true" />
          <span>Environment and header values are hidden; arguments and URLs are shown. Copy keeps them hidden.</span>
        </p>

        <dl class="flex flex-col gap-y-1.5 px-5 py-4" data-testid="mcp-fields">
          <div v-for="field in entry.fields" :key="field.label" class="flex gap-5">
            <dt class="w-80 shrink-0 font-mono text-small text-ink-subtle">{{ field.label }}</dt>
            <dd class="min-w-0 break-words font-mono text-mono text-ink">
              {{ field.value }}
              <span v-if="field.isMasked === true" class="ml-2 font-sans text-caption text-ink-subtle">hidden</span>
            </dd>
          </div>
        </dl>

        <details class="group border-t border-border">
          <summary
            class="flex cursor-pointer list-none items-center gap-2 px-5 py-3 text-small font-medium text-ink-muted hover:bg-accent-tint [&::-webkit-details-marker]:hidden"
            data-testid="mcp-snippet-summary"
          >
            <ChevronRight
              :size="14"
              :stroke-width="1.5"
              class="shrink-0 transition-transform group-open:rotate-90"
              aria-hidden="true"
            />
            JSON snippet
          </summary>
          <p
            class="flex items-center gap-2 px-5 pb-2.5 text-caption text-ink-subtle"
            data-testid="mcp-snippet-note"
          >
            <Info :size="14" :stroke-width="1.5" class="shrink-0" aria-hidden="true" />
            <span>
              Normalised view, not a file to paste;
              <span class="font-mono">envFile</span> contents are not read.
            </span>
          </p>
          <pre
            class="mx-5 mb-5 overflow-x-auto rounded-row border border-border bg-canvas p-3 font-mono text-mono text-ink"
            data-testid="mcp-snippet"
          >{{ entry.snippet }}</pre>
        </details>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { Check, ChevronRight, ExternalLink, EyeOff, Info, Network, TriangleAlert } from '@lucide/vue'
import { computed } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import type { AgentId } from '../../../../src/shared/agents'
import Button from '@/components/ui/Button/Button.vue'
import EmptyState from '@/components/ui/EmptyState/EmptyState.vue'
import PageHeader from '@/components/ui/PageHeader/PageHeader.vue'

import { REVEAL_TITLE } from '../shared/no-ops'
import NotFoundView from '../shared/NotFoundView.vue'
import McpAgentMark from './McpAgentMark.vue'
import StatusChip from '../shared/StatusChip.vue'
import { useMcpPrototypeStore } from './store'
import { enablementCopy } from './views'

/**
 * One MCP name's drill-down: a panel per present agent, in registry order,
 * with that agent's own field labels. The rows and panels share one presence
 * rule and one field order (`views.ts`), so the page cannot describe an entry
 * the table did not.
 *
 * A panel's header carries identity, health, transport and enablement; the
 * source path sits directly under it, where Reveal belongs. The problem strip is
 * flush with the panel rather than a card inside a card.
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
