<template>
  <main v-if="detail !== undefined" class="flex min-h-0 flex-1 flex-col bg-canvas" data-testid="mcp-detail">
    <div ref="entriesRoot" class="flex w-full flex-col gap-5 px-8 pt-6 pb-12">
      <RouterLink
        :to="{ name: 'mcp' }"
        class="self-start text-small text-accent-strong hover:underline"
        data-testid="mcp-back"
        @click.prevent="back"
      >
        ‹ All servers
      </RouterLink>

      <PageHeader>
        <template #title>
          <span data-testid="mcp-detail-name">{{ detail.name }}</span>
        </template>
        <template #breadcrumbs>
          <span>Inventory</span>
          <span class="px-1.5" aria-hidden="true">›</span>
          <RouterLink :to="{ name: 'mcp' }" class="hover:text-ink">MCP servers</RouterLink>
          <span class="px-1.5" aria-hidden="true">›</span>
          <span class="font-mono text-mono">{{ detail.key }}</span>
        </template>
        <template #description>
          <span data-testid="mcp-detail-meta">
            {{ detail.agents }} of {{ detail.total }} agents configure this name · {{ detail.key }}
          </span>
          <span class="mt-1 block max-w-3xl" data-testid="mcp-detail-lede">{{ lede }}</span>
        </template>
      </PageHeader>

      <section
        v-for="entry in detail.entries"
        :key="entry.agentId"
        class="flex flex-col overflow-hidden rounded-card border border-border bg-surface transition-colors"
        :class="{ 'bg-accent-tint': emphasizedAgent === entry.agentId }"
        :data-mcp-entry="entry.agentId"
        data-testid="mcp-entry"
      >
        <div class="flex flex-wrap items-center gap-3 border-b border-border bg-canvas px-5 py-3">
          <span class="grid size-8 shrink-0 place-items-center rounded-row border border-border bg-surface">
            <AgentMark :agent="entry.agentId" :size="20" />
          </span>
          <h2 class="text-base-medium text-ink" data-testid="mcp-entry-agent">{{ entry.agentName }}</h2>
          <StatusLabel v-if="entry.problem !== undefined" tone="broken" icon="warning">Broken</StatusLabel>
          <span class="font-mono text-mono text-ink" data-testid="mcp-entry-transport">{{ entry.transport }}</span>
          <span class="text-caption text-ink-subtle" data-testid="mcp-entry-enablement">
            {{ enablementCopy(entry.enablement) }}
          </span>
          <span class="flex-1" />
          <RevealButton label="Reveal" variant="ghost" size="sm" data-testid="mcp-reveal" @click="reveal(entry)" />
          <Button v-if="entry.canShowSnippet" variant="secondary" size="sm" data-testid="mcp-copy" @click="copy(entry)">
            Copy as JSON
          </Button>
        </div>

        <div
          v-if="copied === entry.agentId"
          role="status"
          class="flex items-center gap-2 bg-accent-tint px-5 py-2 text-small text-accent-strong"
          data-testid="mcp-copy-feedback"
        >
          <Check :size="14" :stroke-width="1.5" class="shrink-0" aria-hidden="true" />
          <span data-testid="mcp-copied">Copied — values masked</span>
        </div>
        <div
          v-else-if="failed === entry.agentId"
          role="alert"
          class="flex items-center gap-2 bg-status-broken-tint px-5 py-2 text-small text-status-broken"
          data-testid="mcp-copy-feedback"
        >
          <TriangleAlert :size="14" :stroke-width="1.5" class="shrink-0" aria-hidden="true" />
          <span data-testid="mcp-copy-failed">Copy failed — nothing was written to the clipboard.</span>
        </div>

        <div v-if="entry.shadowedCopies.length > 0" class="px-5 pt-4" data-testid="mcp-shadowed-copies">
          <ShadowedCaption
            v-for="shadowed in entry.shadowedCopies"
            :key="`${shadowed.sourceId}:${shadowed.path}`"
            class="mb-2 block border border-border border-l-2 border-l-border-strong bg-surface p-2 px-3 text-small text-ink-muted"
            :precedence-path="shadowed.precedencePath"
            :copy-path="shadowed.path"
            data-testid="mcp-shadowed-copy"
            :data-source="shadowed.sourceId"
          />
        </div>

        <div v-if="entry.problem !== undefined" class="px-5 pt-4">
          <Notice tone="broken" data-testid="mcp-entry-problem">
            <span class="font-medium text-ink">Broken.</span>
            {{ problemCopy(entry.problem, 'mcp') }}
          </Notice>
        </div>

        <p
          v-if="entry.fields.some((field) => field.isMasked)"
          class="flex items-center gap-2 px-5 pt-4 text-caption text-ink-subtle"
          data-testid="mcp-mask-note"
        >
          <EyeOff :size="14" :stroke-width="1.5" class="shrink-0" aria-hidden="true" />
          Environment and header values are hidden; arguments and URLs are shown. Copy keeps them hidden.
        </p>

        <dl class="flex flex-col gap-y-1 px-5 py-4" data-testid="mcp-fields">
          <div v-for="field in entry.fields" :key="field.label" class="flex gap-5">
            <dt class="w-72 shrink-0 font-mono text-small break-words text-ink-subtle">
              {{ field.label }}
            </dt>
            <dd class="min-w-0 break-words font-mono text-mono text-ink">
              {{ field.value }}
              <span v-if="field.isMasked" class="ml-2 font-ui text-caption text-ink-subtle">hidden</span>
            </dd>
          </div>
        </dl>

        <details v-if="entry.canShowSnippet" open class="border-t border-border">
          <summary class="ds-overline cursor-pointer px-5 py-3" data-testid="mcp-snippet-summary">JSON snippet</summary>
          <p class="px-5 text-caption text-ink-subtle" data-testid="mcp-snippet-note">
            Normalised view, not a file to paste; envFile contents are not read.
          </p>
          <pre class="overflow-x-auto px-5 pb-5 font-mono text-mono text-ink" data-testid="mcp-snippet">{{
            entry.snippet
          }}</pre>
        </details>
        <p v-else class="border-t border-border px-5 py-3 text-small text-ink-subtle">
          This agent’s adapter does not support the MCP view.
        </p>
      </section>
    </div>
  </main>

  <main v-else-if="unavailable !== null" class="flex min-h-0 flex-1 flex-col bg-canvas" data-testid="mcp-detail">
    <div class="flex w-full flex-col gap-5 px-8 pt-6 pb-12" data-testid="mcp-detail-unavailable">
      <RouterLink
        :to="{ name: 'mcp' }"
        class="self-start text-small text-accent-strong hover:underline"
        data-testid="mcp-back"
        @click.prevent="back"
      >
        ‹ All servers
      </RouterLink>

      <PageHeader title="MCP servers">
        <template #breadcrumbs>
          <span>Inventory</span>
          <span class="px-1.5" aria-hidden="true">›</span>
          <span>MCP servers</span>
        </template>
      </PageHeader>

      <EmptyState>
        <template #icon>
          <ScanLine :size="24" :stroke-width="1.5" aria-hidden="true" />
        </template>
        <template #title>Nothing to drill into</template>
        <template #description>{{ unavailable }}</template>
        <template #action>
          <Button as-child variant="secondary" size="sm">
            <RouterLink :to="{ name: 'mcp' }">Back to all servers</RouterLink>
          </Button>
        </template>
      </EmptyState>
    </div>
  </main>

  <NotFoundView v-else />
</template>

<script setup lang="ts">
import { Check, EyeOff, ScanLine, TriangleAlert } from '@lucide/vue'
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import type { McpEnablement } from '../../../shared/mcp'
import { normaliseResourceName } from '../../../shared/scan'
import { copyMcpJson, revealInFinder } from '../bridge/client'
import AgentMark from '../components/AgentMark/AgentMark.vue'
import RevealButton from '../components/RevealButton/RevealButton.vue'
import ShadowedCaption from '../components/ShadowedCaption/ShadowedCaption.vue'
import Button from '../components/ui/Button/Button.vue'
import EmptyState from '../components/ui/EmptyState/EmptyState.vue'
import Notice from '../components/ui/Notice/Notice.vue'
import PageHeader from '../components/ui/PageHeader/PageHeader.vue'
import StatusLabel from '../components/ui/StatusLabel/StatusLabel.vue'
import { useCopyFeedback } from '../composables/useCopyFeedback'
import { useHighlight } from '../composables/useHighlight'
import { deriveMcpDetail, type McpEntryView } from '../derive/mcp'
import { problemCopy } from '../derive/problem-copy'
import { useAppStateStore } from '../stores/app-state'
import NotFoundView from './NotFoundView.vue'

/**
 * One MCP name's drill-down (`docs/product/mcp-ux.md`): a panel per present
 * agent, its own field labels, the normalised JSON snippet, and Copy as JSON.
 * The route is the selection; the name is the normalised key, so the attention
 * list's `/mcp/<name>?agent=&source=` lands on the same entry the table drew.
 */
const store = useAppStateStore()
const route = useRoute()
const router = useRouter()

const key = computed(() => normaliseResourceName(String(route.params.name ?? '')))
const detail = computed(() => deriveMcpDetail(store.state?.scan ?? null, key.value, store.state?.adapters ?? []))

const lede = computed(() =>
  detail.value?.entries.length === 1
    ? 'One agent defines this name, so it stands alone rather than matching another agent’s entry.'
    : 'Each entry below is that agent’s own. Masks keep equal values equal across agents; no field-level difference is claimed.',
)

const unavailable = computed(() => {
  if (detail.value !== undefined) return null
  if (store.mcp.kind === 'no-scan') return 'No scan has finished yet, so there is no entry to show.'
  if (store.mcp.kind === 'no-agents') return 'No agents are selected, so no MCP configuration was read.'
  return null
})

const ENABLEMENT_COPY: Readonly<Record<McpEnablement, string>> = {
  on: 'Enabled',
  off: 'Disabled',
  unknown: 'Enablement not read',
}

const enablementCopy = (enablement: McpEnablement): string => ENABLEMENT_COPY[enablement]

const { copied, failed, show: showCopied, fail: showFailed, clear: clearFeedback } = useCopyFeedback()

/** Main resolves the entry and owns the clipboard; the renderer never holds the text. */
const copy = async (entry: McpEntryView): Promise<void> => {
  const reply = await copyMcpJson({ agentId: entry.agentId, name: entry.name })
  // A refusal is reported in the panel that asked; nothing was written, so the
  // success sentence must not appear (`mcp-ux.md`, Copy).
  if (reply.ok) showCopied(entry.agentId)
  else showFailed(entry.agentId)
}

/** The source file is the only route to a real value, so each panel offers it (`mcp.md`). */
const reveal = (entry: McpEntryView): void => {
  void revealInFinder({ kind: 'source', agentId: entry.agentId, sourceId: entry.sourceId })
}

/** The badge belongs to one entry; changing route or entry clears it. */
watch(() => route.fullPath, clearFeedback)

// An attention link names the Installation that raised it: scroll its panel
// into view once and emphasise it. The query is evidence, not state; a stale
// agent or source that no longer matches an entry is ignored.
const entriesRoot = ref<HTMLElement | null>(null)
const { highlighted: emphasizedAgent, highlight } = useHighlight()

const emphasizeEntry = async (): Promise<void> => {
  const agentId = route.query.agent
  const sourceId = route.query.source
  if (typeof agentId !== 'string') return

  const entry = detail.value?.entries.find((candidate) => candidate.agentId === agentId)
  if (entry === undefined) return
  if (typeof sourceId === 'string' && entry.sourceId !== sourceId) return

  await nextTick()
  const panel = entriesRoot.value?.querySelector<HTMLElement>(`[data-mcp-entry="${agentId}"]`) ?? null
  highlight(agentId, panel)
}

watch(() => [route.query.agent, route.query.source, detail.value?.key], emphasizeEntry, { immediate: true })

/** `Esc` and `⌘[` go back to the table, replacing history rather than filling it. */
const back = (): void => {
  void router.replace({ name: 'mcp' })
}

const onKeydown = (event: KeyboardEvent): void => {
  if (event.key === 'Escape' || (event.metaKey && event.key === '[')) {
    event.preventDefault()
    back()
  }
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onUnmounted(() => window.removeEventListener('keydown', onKeydown))
</script>
