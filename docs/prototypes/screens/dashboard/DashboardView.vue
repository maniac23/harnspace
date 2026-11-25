<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <!-- Pinned: a failed scan changes what every number below means, so the
         warning sits above the page header and outside the scroller. In the
         shell it opts out of the window drag region so its Rescan stays
         clickable at the window's edge (ADR 0014). -->
    <div
      v-if="store.facts.isFailedScan"
      class="flex shrink-0 items-center gap-1.5 border-b border-border bg-surface px-8 py-1.5 text-small text-ink-muted"
    >
      <TriangleAlert :size="14" :stroke-width="1.5" class="shrink-0 text-status-broken" aria-hidden="true" />
      <p>
        <strong class="font-medium text-ink">The last scan did not finish.</strong>
        Counts below are from the scan before it.
      </p>
      <Button variant="secondary" size="sm" class="ml-auto shrink-0" :title="RESCAN_TITLE">Rescan</Button>
    </div>

    <div class="min-h-0 flex-1 overflow-y-auto" data-scroller>
      <div class="px-8 pt-8 pb-12">
        <PageHeader title="Dashboard">
          <template #breadcrumbs>
            <span>Overview</span>
            <span class="px-1.5">›</span>
            <span>Dashboard</span>
          </template>
          <template #description>{{ store.facts.description }}</template>
        </PageHeader>

        <div class="mt-2 flex flex-col gap-6">
          <div class="grid grid-cols-4 gap-2">
            <CountCard
              v-for="card in cards"
              :key="card.key"
              :label="card.label"
              :value="card.value"
              :caption="card.caption"
            >
              <template #icon>
                <component :is="card.icon" :size="16" :stroke-width="1.5" aria-hidden="true" />
              </template>
            </CountCard>
          </div>

          <div v-if="store.facts.isScanning" role="status" class="flex items-center gap-3">
            <p class="text-small text-ink-muted">
              <span class="font-medium text-ink">Scanning…</span>
              the counts below are from the last completed scan.
            </p>
            <!-- No shipping indeterminate indicator exists: this is SkillsView's
                 2px pulsing bar, copied so the state can be judged. A Progress
                 component is a recorded component gap, not this page's to invent. -->
            <span class="h-0.5 w-40 animate-pulse rounded-pill bg-accent" aria-hidden="true" />
          </div>

          <Card v-if="degradation" :title="degradation.title">
            <div class="flex flex-col items-start gap-2">
              <StatusLabel tone="broken" icon="warning">Unreadable</StatusLabel>
              <p class="text-base text-ink-muted">{{ degradation.description }}</p>
              <p class="font-mono text-mono text-ink-subtle">{{ degradation.path }}</p>
              <Button variant="secondary" size="sm" :title="REVEAL_TITLE">Reveal in Finder</Button>
            </div>
          </Card>

          <EmptyState v-if="zeroPanel">
            <template #icon>
              <component :is="zeroPanel.icon" :size="20" :stroke-width="1.5" aria-hidden="true" />
            </template>
            <template #title>{{ zeroPanel.title }}</template>
            <template #description>
              {{ zeroPanel.description }}
              <span
                v-if="zeroPanel.folders.length > 0"
                class="mt-1 flex flex-wrap justify-center gap-x-2 gap-y-0.5 font-mono text-mono text-ink-subtle"
              >
                <span v-for="folder in zeroPanel.folders" :key="folder">{{ folder }}</span>
              </span>
            </template>
            <template #action>
              <Button v-if="zeroPanel.action.to" as-child>
                <RouterLink :to="zeroPanel.action.to">{{ zeroPanel.action.label }}</RouterLink>
              </Button>
              <Button v-else variant="secondary" :title="RESCAN_TITLE">{{ zeroPanel.action.label }}</Button>
            </template>
          </EmptyState>

          <section v-else class="flex flex-col gap-3">
            <div class="flex items-baseline gap-2">
              <h2 class="text-title-3 text-ink">Needs attention</h2>
              <span v-if="conditionCount > 0" class="text-small text-ink-subtle">
                {{ conditionCount }} {{ conditionCount === 1 ? 'condition' : 'conditions' }}
              </span>
            </div>
            <AttentionList :surface="store.facts.attention" />
            <p v-if="hasDrifted" class="text-small text-ink-muted">
              Drifted means the files on disk changed after Agent Hub wrote them. A backup from before that change can
              put the installation back.
              <RouterLink :to="backupHref" class="text-accent-strong hover:underline">
                Review restorable backups
              </RouterLink>
            </p>
          </section>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { Bot, Box, FileText, Network, TriangleAlert } from '@lucide/vue'
import { computed } from 'vue'
import { RouterLink } from 'vue-router'

import AttentionList from '@/components/AttentionList/AttentionList.vue'
import Button from '@/components/ui/Button/Button.vue'
import Card from '@/components/ui/Card/Card.vue'
import CountCard from '@/components/ui/CountCard/CountCard.vue'
import EmptyState from '@/components/ui/EmptyState/EmptyState.vue'
import PageHeader from '@/components/ui/PageHeader/PageHeader.vue'
import StatusLabel from '@/components/ui/StatusLabel/StatusLabel.vue'

import { COUNTS } from './fixtures'
import { useDashboardPrototypeStore } from './store'
import { REVEAL_TITLE, RESCAN_TITLE } from '../shared/no-ops'

/**
 * The Dashboard at the ported values: what the selected agents have, and what
 * needs a person's eyes. Four count cards whose labels say what is counted —
 * installations across agents, not rows on the next screen (audit F-10) — and
 * the attention list the renderer derives.
 *
 * Every state's copy, counts and panels live in `views.ts`'s one table, which
 * the store exposes as `facts`; this file is the layout. The rows link to
 * routes this page registers, so a link never leaves the prototype.
 */
const CARD_META = [
  { key: 'skill', icon: FileText, label: 'Skill installations' },
  { key: 'plugin', icon: Box, label: 'Plugin installations' },
  { key: 'mcp', icon: Network, label: 'MCP entries' },
] as const

const store = useDashboardPrototypeStore()
const degradation = computed(() => store.facts.degradation)
const zeroPanel = computed(() => store.facts.zeroPanel)

const cards = computed(() => {
  const current = store.facts
  return [
    ...CARD_META.map((card) => ({
      ...card,
      value: current.counts === 'last-scan' ? COUNTS[card.key] : 0,
      caption: current.captions[card.key],
    })),
    {
      key: 'agents',
      icon: Bot,
      label: 'Agents available',
      value: current.available,
      caption: current.agentsCaption,
    },
  ]
})

const attentionRows = computed(() =>
  store.facts.attention.kind === 'conditions' ? store.facts.attention.rows : [],
)
const conditionCount = computed(() => attentionRows.value.length)
const driftedRows = computed(() => attentionRows.value.filter((row) => row.status === 'drifted'))
const hasDrifted = computed(() => driftedRows.value.length > 0)

/**
 * F-10's deep link: filter the backups by the one drifted Installation when
 * there is one, because a filtered list is what a person needs to restore it.
 * With several drifted rows the link stays unfiltered, since no single row is
 * the one the person came from.
 */
const backupHref = computed(() => {
  const [only] = driftedRows.value
  if (driftedRows.value.length !== 1 || only === undefined) return '/settings/backups'
  return `/settings/backups?agent=${encodeURIComponent(only.agentId)}&path=${encodeURIComponent(only.path)}`
})
</script>
