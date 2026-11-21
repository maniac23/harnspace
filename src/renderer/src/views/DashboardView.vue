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
        <dt class="text-base text-text-muted">{{ RESOURCE_KIND_PLURALS[kind] }}</dt>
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

    <section class="mt-(--ah-space-9) flex max-w-2xl flex-col gap-(--ah-space-4)" data-testid="dashboard-attention">
      <h2 class="text-title-3 text-text">Needs attention</h2>
      <AttentionList :surface="store.attention" />
    </section>
  </main>
</template>

<script setup lang="ts">
import { RESOURCE_KINDS } from '../../../shared/scan'
import AttentionList from '../components/AttentionList/AttentionList.vue'
import { RESOURCE_KIND_PLURALS } from '../derive/resource-kinds'
import { useAppStateStore } from '../stores/app-state'

// The Dashboard composition is #26's. This shell exists so the counts and the
// attention list have one renderer reading them from a pushed state, and every
// count is derived there.
const store = useAppStateStore()
</script>
