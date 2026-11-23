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
        to="/settings/backups"
        class="text-base-medium text-accent-strong hover:underline"
        data-testid="dashboard-backups-link"
      >
        Backups
      </RouterLink>
      <RouterLink
        to="/settings/about"
        class="text-base-medium text-accent-strong hover:underline"
        data-testid="dashboard-about-link"
      >
        About
      </RouterLink>
    </header>

    <div class="mx-auto flex w-full max-w-5xl flex-col gap-(--ah-space-8) px-(--ah-space-9) py-(--ah-space-9)">
      <dl class="grid grid-cols-4 gap-(--ah-space-5)" aria-label="Inventory summary">
        <div
          v-for="kind in RESOURCE_KINDS"
          :key="kind"
          class="flex flex-col gap-(--ah-space-2) rounded-lg border border-border bg-surface p-(--ah-space-6)"
        >
          <dt class="text-caption uppercase tracking-overline text-text-muted">{{ RESOURCE_KIND_PLURALS[kind] }}</dt>
          <dd class="font-mono text-display tabular-nums text-text" :data-testid="`dashboard-count-${kind}`">
            {{ store.counts[kind] }}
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
import { computed } from 'vue'
import { RouterLink } from 'vue-router'

import { RESOURCE_KINDS } from '../../../shared/scan'
import AttentionList from '../components/AttentionList/AttentionList.vue'
import { useScanFreshness } from '../composables/useScanFreshness'
import { RESOURCE_KIND_PLURALS } from '../derive/resource-kinds'
import { useAppStateStore } from '../stores/app-state'

/**
 * The Dashboard answers "what do I have" from the one pushed state, so the
 * counts and the availability line are already filled while a newer scan is
 * running and before the first one has finished. A zero is only shown as a
 * zero when it is known; no-scan and no-selection say which absence it is.
 */
const store = useAppStateStore()
const freshness = useScanFreshness()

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
