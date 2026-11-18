<template>
  <main class="min-h-screen bg-canvas px-(--ah-space-9) py-(--ah-space-9)" data-testid="dashboard">
    <header class="flex items-baseline justify-between gap-(--ah-space-5)">
      <h1 class="text-title-2 text-text">Dashboard</h1>
      <p class="font-mono text-mono text-text-subtle" data-testid="dashboard-version">
        Version {{ store.appVersion ?? 'unknown' }}
      </p>
    </header>

    <p class="mt-(--ah-space-5) text-body text-text-muted">
      Served from <code class="font-mono text-mono text-text">app://agent-hub</code> inside the packaged app.
    </p>

    <dl class="mt-(--ah-space-7) flex gap-(--ah-space-9)" data-testid="dashboard-counts">
      <div v-for="kind in RESOURCE_KINDS" :key="kind">
        <dt class="text-base text-text-muted">{{ KIND_LABELS[kind] }}</dt>
        <dd class="font-mono text-title-2 text-text" :data-testid="`dashboard-count-${kind}`">
          {{ store.counts[kind] }}
        </dd>
      </div>
      <div>
        <dt class="text-base text-text-muted">Agents available</dt>
        <dd class="font-mono text-title-2 text-text" data-testid="dashboard-agents-available">
          {{ store.availableAgentCount }}
        </dd>
      </div>
    </dl>

    <p v-if="store.state?.scan === null" class="mt-(--ah-space-5) text-base text-text-subtle">
      Counts arrive with the first scan.
    </p>
  </main>
</template>

<script setup lang="ts">
import { RESOURCE_KINDS, type ResourceKind } from '../../../shared/scan'
import { useAppStateStore } from '../stores/app-state'

// The Dashboard composition is #26's. This shell exists so the counts have one
// renderer reading them from a pushed state, and every count is derived there.
const KIND_LABELS: Record<ResourceKind, string> = {
  skill: 'Skills',
  plugin: 'Plugins',
  mcp: 'MCP servers',
}

const store = useAppStateStore()
</script>
