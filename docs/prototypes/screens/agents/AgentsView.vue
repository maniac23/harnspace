<template>
  <div class="min-h-0 flex-1 overflow-y-auto" data-scroller data-testid="agents-scroll">
    <div class="mx-auto flex w-full max-w-6xl flex-col gap-4 px-8 pt-8 pb-12">
      <PageHeader title="Agents">
        <template #breadcrumbs>
          <span>Inventory</span>
          <span class="px-1.5">›</span>
          <span>Agents</span>
        </template>
        <template #description>{{ store.facts.description }}</template>
        <template #actions>
          <Pill :variant="freshnessOk ? 'ok' : 'neutral'" size="md" dot class="h-7 gap-2 px-3.5">
            {{ store.facts.freshness }}
          </Pill>
          <Button variant="secondary" size="lg" :title="RESCAN_TITLE">
            <RefreshCw :size="16" :stroke-width="1.5" aria-hidden="true" />
            Rescan
          </Button>
        </template>
      </PageHeader>

      <div v-if="store.facts.scanning !== undefined" role="status" class="flex flex-wrap items-center gap-3">
        <p class="text-small text-ink-muted">
          <span class="font-medium text-ink">Scanning…</span>
          the cards below are from the last completed scan.
        </p>
        <!-- No shipping indeterminate indicator exists: the 2px pulse is the
             prototype pages' shared stand-in, not this screen's new visual. -->
        <span class="h-0.5 w-40 animate-pulse rounded-pill bg-accent" aria-hidden="true" />
        <span class="font-mono text-caption text-ink-subtle">{{ store.facts.scanning.progress }}</span>
      </div>

      <!-- The zero state qualifies every card below it, so it sits above them
           and the cards stay: absent agents are a fact the screen still shows. -->
      <EmptyState v-if="store.facts.empty !== undefined" data-testid="agents-zero" :data-zero-state="store.state">
        <template #icon>
          <Bot :size="20" :stroke-width="1.5" aria-hidden="true" />
        </template>
        <template #title>{{ store.facts.empty.title }}</template>
        <template #description>
          <span>{{ store.facts.empty.description }}</span>
          <span
            v-if="store.facts.empty.folders !== undefined && store.facts.empty.folders.length > 0"
            class="mt-2 flex flex-col gap-y-0.5 font-mono text-caption text-ink-subtle"
          >
            <span v-for="folder in store.facts.empty.folders" :key="folder">{{ folder }}</span>
          </span>
        </template>
        <template #action>
          <Button v-if="store.facts.empty.action.to !== undefined" as-child variant="secondary" size="sm">
            <RouterLink :to="store.facts.empty.action.to">{{ store.facts.empty.action.label }}</RouterLink>
          </Button>
          <Button v-else variant="secondary" size="sm" :title="RESCAN_TITLE">
            {{ store.facts.empty.action.label }}
          </Button>
        </template>
      </EmptyState>

      <div class="grid grid-cols-1 gap-4 xl:grid-cols-2" data-testid="agents-list">
        <AgentCard v-for="agent in store.agents" :key="agent.id" :agent="agent" />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { Bot, RefreshCw } from '@lucide/vue'
import { computed } from 'vue'
import { RouterLink } from 'vue-router'

import Button from '@/components/ui/Button/Button.vue'
import EmptyState from '@/components/ui/EmptyState/EmptyState.vue'
import PageHeader from '@/components/ui/PageHeader/PageHeader.vue'
import Pill from '@/components/ui/Pill/Pill.vue'

import { RESCAN_TITLE } from '../shared/no-ops'
import AgentCard from './AgentCard.vue'
import { useAgentsPrototypeStore } from './store'

/**
 * The Agents screen: one card per agent in registry order, each whole on its
 * own — availability, capability per kind and every source. The zero state is
 * the only thing above the cards; there is no filter, no sorting and no
 * selection control, because selection lives in Settings → Agents.
 */
const store = useAgentsPrototypeStore()

const freshnessOk = computed(() => store.facts.freshness.startsWith('Scanned'))
</script>
