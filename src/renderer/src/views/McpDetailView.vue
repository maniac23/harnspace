<template>
  <main class="flex min-h-screen flex-col bg-canvas" data-testid="mcp-detail">
    <header
      class="flex h-(--ah-size-toolbar) shrink-0 items-center gap-(--ah-space-5) border-b border-border px-(--ah-space-6)"
    >
      <h1 class="text-title-3 text-text">MCP drill-down</h1>
      <span class="flex-1" />
      <p class="text-small text-text-subtle" data-testid="mcp-detail-freshness">{{ freshness }}</p>
      <RouterLink
        to="/dashboard"
        class="text-base-medium text-accent-strong hover:underline"
        data-testid="mcp-detail-dashboard-link"
      >
        Dashboard
      </RouterLink>
    </header>

    <div
      v-if="detail !== undefined"
      ref="entriesRoot"
      class="mx-auto flex w-full max-w-4xl flex-col gap-(--ah-space-6) px-(--ah-space-9) py-(--ah-space-9)"
    >
      <RouterLink
        :to="{ name: 'mcp' }"
        class="self-start text-small text-accent-strong hover:underline"
        data-testid="mcp-back"
      >
        ‹ All servers
      </RouterLink>

      <div class="flex flex-col gap-(--ah-space-3)">
        <h2 class="text-title-2 text-text" data-testid="mcp-detail-name">{{ detail.name }}</h2>
        <p class="text-small text-text-subtle" data-testid="mcp-detail-meta">
          {{ detail.agents }} of {{ detail.total }} agents configure this name · {{ detail.key }}
        </p>
        <p class="max-w-3xl text-body text-text-muted" data-testid="mcp-detail-lede">
          {{
            detail.entries.length === 1
              ? 'One agent defines this name, so it stands alone rather than matching another agent’s entry.'
              : 'Each entry below is that agent’s own. Masks keep equal values equal across agents; no field-level difference is claimed.'
          }}
        </p>
      </div>

      <section
        v-for="entry in detail.entries"
        :key="entry.agentId"
        class="flex flex-col overflow-hidden rounded-lg border border-border bg-surface transition-colors"
        :class="{ 'bg-accent-tint': emphasizedAgent === entry.agentId }"
        :data-mcp-entry="entry.agentId"
        data-testid="mcp-entry"
      >
        <div
          class="flex flex-wrap items-center gap-(--ah-space-4) border-b border-border px-(--ah-space-5) py-(--ah-space-4)"
        >
          <h2 class="text-base-medium text-text" data-testid="mcp-entry-agent">{{ entry.agentName }}</h2>
          <span class="font-mono text-mono text-text" data-testid="mcp-entry-transport">{{ entry.transport }}</span>
          <span class="text-caption text-text-subtle" data-testid="mcp-entry-enablement">
            {{ enablementCopy(entry.enablement) }}
          </span>
          <span class="flex-1" />
          <span v-if="copiedAgentId === entry.agentId" class="text-caption text-accent-strong" data-testid="mcp-copied">
            Copied — values masked
          </span>
          <Button variant="ghost" size="sm" data-testid="mcp-reveal" @click="reveal(entry)">Reveal</Button>
          <Button v-if="entry.canShowSnippet" variant="secondary" size="sm" data-testid="mcp-copy" @click="copy(entry)">
            Copy as JSON
          </Button>
        </div>

        <div
          v-if="entry.problem !== undefined"
          class="mx-(--ah-space-5) mt-(--ah-space-4) flex gap-(--ah-space-3) border border-border border-l-2 border-l-status-broken bg-surface px-(--ah-space-4) py-(--ah-space-3)"
          data-testid="mcp-entry-problem"
        >
          <TriangleAlert class="mt-px size-(--ah-type-caption-size) shrink-0 text-status-broken" aria-hidden="true" />
          <p class="text-small text-text-muted">
            <span class="text-base-medium text-text">Broken.</span>
            {{ problemCopy(entry.problem, 'mcp') }}
          </p>
        </div>

        <dl class="flex flex-col gap-y-(--ah-space-1) px-(--ah-space-5) py-(--ah-space-4)" data-testid="mcp-fields">
          <div v-for="field in entry.fields" :key="field.label" class="flex gap-(--ah-space-5)">
            <dt class="min-w-(--ah-size-key-column-width) shrink-0 font-mono text-mono text-text-subtle">
              {{ field.label }}
            </dt>
            <dd class="min-w-0 break-words font-mono text-mono text-text">
              {{ field.value }}
              <span v-if="field.isMasked" class="ml-(--ah-space-2) font-sans text-caption text-text-subtle"
                >hidden</span
              >
            </dd>
          </div>
        </dl>

        <details v-if="entry.canShowSnippet" open class="border-t border-border">
          <summary
            class="cursor-pointer px-(--ah-space-5) py-(--ah-space-3) text-caption uppercase tracking-overline text-text-subtle"
          >
            JSON snippet
          </summary>
          <pre
            class="overflow-x-auto px-(--ah-space-5) pb-(--ah-space-5) font-mono text-mono text-text"
            data-testid="mcp-snippet"
            >{{ entry.snippet }}</pre>
        </details>
        <p v-else class="border-t border-border px-(--ah-space-5) py-(--ah-space-3) text-small text-text-subtle">
          This agent’s adapter does not support the MCP view.
        </p>
      </section>
    </div>

    <div
      v-else-if="store.mcp.kind === 'no-scan' || store.mcp.kind === 'no-agents'"
      class="mx-auto flex w-full max-w-4xl flex-col gap-(--ah-space-3) px-(--ah-space-9) py-(--ah-space-9)"
      data-testid="mcp-detail-unavailable"
    >
      <h2 class="text-title-3 text-text">Nothing to drill into</h2>
      <p class="max-w-3xl text-small text-text-muted">
        {{
          store.mcp.kind === 'no-scan'
            ? 'No scan has finished yet, so there is no entry to show.'
            : 'No agents are selected, so no MCP configuration was read.'
        }}
      </p>
    </div>

    <NotFoundView v-else />
  </main>
</template>

<script setup lang="ts">
import { TriangleAlert } from '@lucide/vue'
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import type { McpEnablement } from '../../../shared/mcp'
import { normaliseResourceName } from '../../../shared/scan'
import { copyMcpJson, revealInFinder } from '../bridge/client'
import Button from '../components/ui/Button/Button.vue'
import { useCopyFeedback } from '../composables/useCopyFeedback'
import { useHighlight } from '../composables/useHighlight'
import { useScanFreshness } from '../composables/useScanFreshness'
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
const freshness = useScanFreshness()

const key = computed(() => normaliseResourceName(String(route.params.name ?? '')))
const detail = computed(() => deriveMcpDetail(store.state?.scan ?? null, key.value, store.state?.adapters ?? []))

const ENABLEMENT_COPY: Readonly<Record<McpEnablement, string>> = {
  on: 'Enabled',
  off: 'Disabled',
  unknown: 'Enablement not read',
}

const enablementCopy = (enablement: McpEnablement): string => ENABLEMENT_COPY[enablement]

const { copied: copiedAgentId, show: showCopied, clear: clearCopied } = useCopyFeedback()

/** Main resolves the entry and owns the clipboard; the renderer never holds the text. */
const copy = async (entry: McpEntryView): Promise<void> => {
  const reply = await copyMcpJson({ agentId: entry.agentId, name: entry.name })
  if (reply.ok) showCopied(entry.agentId)
}

/** The source file is the only route to a real value, so each panel offers it (`mcp.md`). */
const reveal = (entry: McpEntryView): void => {
  void revealInFinder({ kind: 'source', agentId: entry.agentId, sourceId: entry.sourceId })
}

/** The badge belongs to one entry; changing entry or route clears it. */
watch(() => detail.value?.key, clearCopied)

// An attention link names the Installation that raised it: scroll its panel
// into view once and emphasise it. The query is evidence, not state.
const entriesRoot = ref<HTMLElement | null>(null)
const { highlighted: emphasizedAgent, highlight } = useHighlight()

const emphasizeEntry = async (): Promise<void> => {
  const agentId = route.query.agent
  if (typeof agentId !== 'string') return
  if (detail.value?.entries.some((entry) => entry.agentId === agentId) !== true) return

  await nextTick()
  const panel = entriesRoot.value?.querySelector<HTMLElement>(`[data-mcp-entry="${agentId}"]`) ?? null
  highlight(agentId, panel)
}

watch(() => [route.query.agent, detail.value?.key], emphasizeEntry, { immediate: true })

/** `Esc` and `⌘[` go back to the table, replacing history rather than filling it. */
const onKeydown = (event: KeyboardEvent): void => {
  if (event.key === 'Escape' || (event.metaKey && event.key === '[')) {
    event.preventDefault()
    void router.replace({ name: 'mcp' })
  }
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onUnmounted(() => window.removeEventListener('keydown', onKeydown))
</script>
