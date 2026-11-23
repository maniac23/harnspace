<template>
  <main class="flex min-h-screen flex-col bg-canvas" data-testid="dashboard">
    <header
      class="flex h-(--ah-size-toolbar) shrink-0 items-center gap-(--ah-space-5) border-b border-border px-(--ah-space-6)"
    >
      <h1 class="text-title-3 text-text">Dashboard</h1>
      <span class="flex-1" />
      <p class="font-mono text-mono text-text-subtle" data-testid="dashboard-version">
        Version {{ store.appVersion ?? 'unknown' }}
      </p>
      <p class="text-small text-text-subtle" data-testid="dashboard-freshness">{{ freshness }}</p>
      <RouterLink
        to="/plugins"
        class="text-base-medium text-accent-strong hover:underline"
        data-testid="dashboard-plugins-link"
      >
        Plugins
      </RouterLink>
      <RouterLink
        to="/mcp"
        class="text-base-medium text-accent-strong hover:underline"
        data-testid="dashboard-mcp-link"
      >
        MCP servers
      </RouterLink>
      <RouterLink
        to="/agents"
        class="text-base-medium text-accent-strong hover:underline"
        data-testid="dashboard-agents-link"
      >
        Agents
      </RouterLink>
      <RouterLink
        to="/settings"
        class="text-base-medium text-accent-strong hover:underline"
        data-testid="dashboard-settings-link"
      >
        Settings
      </RouterLink>
    </header>

    <div class="mx-auto flex w-full max-w-5xl flex-col gap-(--ah-space-8) px-(--ah-space-9) py-(--ah-space-9)">
      <dl class="grid grid-cols-4 gap-(--ah-space-5)" aria-label="Inventory summary">
        <div
          v-for="kind in RESOURCE_KINDS"
          :key="kind"
          class="flex flex-col gap-(--ah-space-2) rounded-lg border border-border bg-surface p-(--ah-space-6)"
          data-testid="dashboard-kind-card"
          :data-kind="kind"
        >
          <dt class="text-caption uppercase tracking-overline text-text-muted">{{ RESOURCE_KIND_PLURALS[kind] }}</dt>
          <dd class="font-mono text-display tabular-nums text-text" :data-testid="`dashboard-count-${kind}`">
            {{ store.counts[kind] }}
          </dd>

          <dd
            v-for="issue in degradations[kind]"
            :key="`${issue.agentId}:${issue.sourceId ?? issue.state}`"
            class="flex flex-col gap-(--ah-space-2) border-l-2 bg-surface-raised px-(--ah-space-3) py-(--ah-space-2)"
            :class="DEGRADATION_STYLES[issue.state].border"
            data-testid="dashboard-kind-error"
            :data-agent-id="issue.agentId"
            :data-state="issue.state"
          >
            <span class="flex items-center gap-(--ah-space-2)">
              <TriangleAlert
                class="size-(--ah-type-caption-size) shrink-0"
                :class="DEGRADATION_STYLES[issue.state].tone"
                aria-hidden="true"
              />
              <span class="text-caption" :class="DEGRADATION_STYLES[issue.state].tone">
                {{ DEGRADATION_STYLES[issue.state].label }}
              </span>
            </span>
            <p class="text-small text-text-muted">{{ degradationMessage(issue, kind) }}</p>
            <template v-if="issue.path !== undefined">
              <code class="font-mono text-mono break-all text-text-subtle">{{ issue.path }}</code>
              <Button
                variant="secondary"
                size="sm"
                class="self-start"
                data-testid="dashboard-kind-reveal"
                @click="reveal(issue)"
              >
                Reveal in Finder
              </Button>
            </template>
          </dd>

          <dd class="text-small text-text-subtle">across selected agents</dd>
        </div>

        <div class="flex flex-col gap-(--ah-space-2) rounded-lg border border-border bg-surface p-(--ah-space-6)">
          <dt class="text-caption uppercase tracking-overline text-text-muted">Agents available</dt>
          <dd class="font-mono text-display tabular-nums text-text" data-testid="dashboard-agents-available">
            {{ store.agents.summary.available }}
          </dd>
          <dd class="text-small text-text-subtle" data-testid="dashboard-availability-note">{{ availabilityNote }}</dd>
        </div>
      </dl>

      <p
        v-if="notice !== undefined"
        class="border border-border bg-surface p-(--ah-space-5) text-small text-text-muted"
        data-testid="dashboard-notice"
      >
        {{ notice }}
      </p>

      <section class="flex flex-col gap-(--ah-space-4)" data-testid="dashboard-attention">
        <div class="flex items-baseline gap-(--ah-space-4)">
          <h2 class="text-title-3 text-text">Needs attention</h2>
          <span v-if="attentionCount > 0" class="text-small text-text-subtle" data-testid="dashboard-attention-count">
            {{ attentionCount }} {{ attentionCount === 1 ? 'condition' : 'conditions' }}
          </span>
        </div>
        <AttentionList :surface="store.attention" />
      </section>
    </div>
  </main>
</template>

<script setup lang="ts">
import { TriangleAlert } from '@lucide/vue'
import { computed } from 'vue'
import { RouterLink } from 'vue-router'

import { RESOURCE_KINDS, type ResourceKind } from '../../../shared/scan'
import { revealInFinder } from '../bridge/client'
import AttentionList from '../components/AttentionList/AttentionList.vue'
import Button from '../components/ui/Button/Button.vue'
import { useScanFreshness } from '../composables/useScanFreshness'
import { type KindDegradation, type KindDegradationState, kindDegradations } from '../derive/agents'
import { problemCodeCopy } from '../derive/problem-copy'
import { RESOURCE_KIND_NOUNS, RESOURCE_KIND_PLURALS } from '../derive/resource-kinds'
import { useAppStateStore } from '../stores/app-state'

/**
 * The Dashboard answers "what do I have" from the one pushed state, so the
 * counts and the availability line are already filled while a newer scan is
 * running and before the first one has finished. A zero is only shown as a
 * zero when it is known; no-scan and no-selection say which absence it is.
 *
 * A kind the scan could not read whole is unknown, not empty
 * (`docs/product/dashboard-ux.md`): its card keeps the count of what was read
 * and names the source that failed, with Reveal for that source.
 */
const store = useAppStateStore()
const freshness = useScanFreshness()

const DEGRADATION_STYLES: Readonly<
  Record<KindDegradationState, { readonly label: string; readonly border: string; readonly tone: string }>
> = {
  unreadable: { label: 'Unreadable', border: 'border-l-status-broken', tone: 'text-status-broken' },
  partial: { label: 'Partial', border: 'border-l-status-drifted', tone: 'text-status-drifted' },
}

const degradations = computed(() => kindDegradations(store.agents))

const degradationMessage = (issue: KindDegradation, kind: ResourceKind): string => {
  const noun = RESOURCE_KIND_NOUNS[kind]
  if (issue.state === 'unreadable') {
    return `Could not read ${issue.agentName}’s ${noun} source. That kind is unknown, not empty, and the count is only what was read.`
  }

  const reason = issue.problemCode === undefined ? '' : ` ${problemCodeCopy(issue.problemCode, kind)}`
  return `Only part of ${issue.agentName}’s ${noun} source was read, so the count may be incomplete.${reason}`
}

const reveal = (issue: KindDegradation): void => {
  if (issue.sourceId === undefined) return
  void revealInFinder({ kind: 'source', agentId: issue.agentId, sourceId: issue.sourceId })
}

const availabilityNote = computed(() => {
  switch (store.agents.summary.kind) {
    case 'no-scan':
      return 'availability arrives with the first scan'
    case 'none-selected':
      return 'no agents are selected'
    case 'awaiting-scan':
      return 'waiting for the next scan'
    case 'none-available':
      return 'none of the selected agents were found'
    case 'some':
      return `of ${store.agents.summary.total} agents`
  }
})

const notice = computed(() => {
  switch (store.agents.summary.kind) {
    case 'no-scan':
      return 'No scan has finished yet. Counts and availability are zero until one does; the window stays useful rather than showing a spinner over nothing.'
    case 'none-selected':
      return 'No agents are selected, so nothing is being read. Choose at least one agent in Settings → Agents; until then every count is a true zero.'
    case 'awaiting-scan':
      return 'The selection changed and the next scan has not covered it yet. Availability and counts update when that scan finishes.'
    case 'none-available':
      return 'None of the selected agents were found on this Mac. Agent Hub looked for their user-level folders; launch one once, then rescan.'
    case 'some':
      return undefined
  }
})

const attentionCount = computed(() => (store.attention.kind === 'conditions' ? store.attention.rows.length : 0))
</script>
