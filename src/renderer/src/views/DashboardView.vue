<template>
  <main class="flex min-h-0 flex-1 flex-col bg-canvas" data-testid="dashboard">
    <div class="w-full px-8 pt-8 pb-12">
      <PageHeader title="Dashboard">
        <template #breadcrumbs>
          <span>Overview</span>
          <span class="px-1.5" aria-hidden="true">›</span>
          <span>Dashboard</span>
        </template>
        <template #description>{{ presentation.description }}</template>
      </PageHeader>

      <div class="mt-2 flex flex-col gap-6">
        <section class="grid grid-cols-4 gap-2" aria-label="Inventory summary">
          <div
            v-for="kind in RESOURCE_KINDS"
            :key="kind"
            class="flex flex-col gap-2"
            data-testid="dashboard-kind-card"
            :data-kind="kind"
          >
            <CountCard :label="KIND_LABELS[kind]" :value="countTexts[kind]" :caption="presentation.countCaption">
              <template #icon>
                <component :is="KIND_ICONS[kind]" :size="16" :stroke-width="1.5" aria-hidden="true" />
              </template>
              <template #value="{ value: count }">
                <span :data-testid="`dashboard-count-${kind}`">{{ count }}</span>
              </template>
            </CountCard>

            <div
              v-for="issue in degradations[kind]"
              :key="`${issue.agentId}:${issue.sourceId ?? issue.state}`"
              class="flex flex-col gap-2 rounded-card border border-border bg-surface p-4"
              data-testid="dashboard-kind-error"
              :data-agent-id="issue.agentId"
              :data-state="issue.state"
            >
              <StatusLabel :tone="DEGRADATION_STYLES[issue.state].tone" icon="warning">
                {{ DEGRADATION_STYLES[issue.state].label }}
              </StatusLabel>
              <p class="text-small text-ink-muted">{{ degradationMessage(issue, kind) }}</p>
              <template v-if="issue.path !== undefined">
                <code class="font-mono text-mono break-all text-ink-subtle">{{ issue.path }}</code>
                <RevealButton
                  label="Reveal in Finder"
                  :aria-label="`Reveal the ${RESOURCE_KIND_NOUNS[kind]} source for ${issue.agentName} in Finder`"
                  variant="secondary"
                  size="sm"
                  class="self-start"
                  data-testid="dashboard-kind-reveal"
                  @click="reveal(issue)"
                />
              </template>
            </div>
          </div>

          <CountCard
            label="Agents available"
            :value="presentation.availability"
            :caption="presentation.availabilityCaption"
          >
            <template #icon>
              <Bot :size="16" :stroke-width="1.5" aria-hidden="true" />
            </template>
            <template #value="{ value }">
              <span data-testid="dashboard-agents-available">{{ value }}</span>
            </template>
          </CountCard>
        </section>

        <div v-if="store.isScanning" role="status" class="flex items-center gap-3">
          <p class="text-small text-ink-muted">
            <span class="font-medium text-ink">Scanning…</span>
            the counts below are from the last completed scan.
          </p>
          <ProgressBar class="w-40" />
        </div>

        <Notice
          v-for="notice in store.recoveryNotices"
          :key="notice.action"
          tone="neutral"
          is-dismissible
          :data-action="notice.action"
          data-testid="dashboard-recovery-notice"
          @dismiss="store.dismissRecovery(notice.action)"
        >
          {{ notice.message }}
          <StatusLabel
            v-if="notice.action === 'committed'"
            tone="neutral"
            icon="check"
            class="ml-1"
            data-testid="dashboard-recovery-verified"
          >
            {{ VERIFIED_LABEL }}
          </StatusLabel>
          <template v-if="notice.action === 'unresolved'" #action>
            <Button as-child variant="secondary" size="sm">
              <RouterLink :to="SHIPPED_ROUTE_PATHS.settingsBackups">Open Backups</RouterLink>
            </Button>
          </template>
        </Notice>

        <Notice v-if="panel?.kind === 'notice'" tone="neutral" data-testid="dashboard-notice">
          {{ panel.message }}
        </Notice>

        <EmptyState v-else-if="panel?.kind === 'empty'" data-testid="dashboard-notice" :data-variant="panel.variant">
          <template #icon>
            <component :is="panel.icon" :size="20" :stroke-width="1.5" aria-hidden="true" />
          </template>
          <template #title>{{ panel.title }}</template>
          <template #description>
            {{ panel.message }}
            <span
              v-if="panel.folders.length > 0"
              class="mt-1 flex flex-wrap justify-center gap-x-2 gap-y-0.5 font-mono text-mono text-ink-subtle"
            >
              <span v-for="folder in panel.folders" :key="folder">{{ folder }}</span>
            </span>
          </template>
          <template #action>
            <Button v-if="panel.action.to !== undefined" as-child>
              <RouterLink :to="panel.action.to">{{ panel.action.label }}</RouterLink>
            </Button>
            <Button v-else variant="secondary" @click="rescan">
              <RefreshCw :size="16" :stroke-width="1.5" aria-hidden="true" />
              {{ panel.action.label }}
            </Button>
          </template>
        </EmptyState>

        <section
          v-if="panel === undefined || panel.kind === 'notice' || recoveryAttentionCount > 0"
          class="flex flex-col gap-3"
          data-testid="dashboard-attention"
        >
          <div class="flex items-baseline gap-2">
            <h2 class="text-title-3 text-ink">Needs attention</h2>
            <span v-if="attentionCount > 0" class="text-small text-ink-subtle" data-testid="dashboard-attention-count">
              {{ attentionCount }} {{ attentionCount === 1 ? 'condition' : 'conditions' }}
            </span>
          </div>
          <AttentionList :surface="store.attention" />
        </section>
      </div>
    </div>
  </main>
</template>

<script setup lang="ts">
import { Bot, Box, FileText, FolderSearch, FolderX, Network, RefreshCw } from '@lucide/vue'
import { computed, type Component } from 'vue'
import { RouterLink } from 'vue-router'

import { RESOURCE_KINDS, type ResourceKind } from '../../../shared/scan'
import { revealInFinder } from '../bridge/client'
import AttentionList from '../components/AttentionList/AttentionList.vue'
import RevealButton from '../components/RevealButton/RevealButton.vue'
import Button from '../components/ui/Button/Button.vue'
import CountCard from '../components/ui/CountCard/CountCard.vue'
import EmptyState from '../components/ui/EmptyState/EmptyState.vue'
import Notice from '../components/ui/Notice/Notice.vue'
import PageHeader from '../components/ui/PageHeader/PageHeader.vue'
import ProgressBar from '../components/ui/ProgressBar/ProgressBar.vue'
import StatusLabel from '../components/ui/StatusLabel/StatusLabel.vue'
import {
  type KindDegradation,
  type KindDegradationState,
  kindDegradations,
  selectedAgentRootFolders,
} from '../derive/agents'
import { sourceProblemCodeCopy } from '../derive/problem-copy'
import { RESOURCE_KIND_NOUNS } from '../derive/resource-kinds'
import { VERIFIED_LABEL } from '../derive/write-copy'
import { SHIPPED_ROUTE_PATHS } from '../routes'
import { useAppStateStore } from '../stores/app-state'

/**
 * The Dashboard answers "what do I have" from the one pushed state, so the
 * counts and the availability line are already filled while a newer scan is
 * running and before the first one has finished.
 *
 * The five states and their precedence live in `derive/agents.ts`, following
 * `docs/product/dashboard-ux.md`. A count that is not known is an em dash with
 * a caption naming the absence; only a count read from a scan is a number, and
 * a known zero says why it is zero.
 *
 * A kind the scan could not read whole is unknown, not empty: its card keeps
 * the count of what was read and names the source that failed, with Reveal for
 * that source.
 */
const store = useAppStateStore()

const UNKNOWN_COUNT = '—'
const NO_AGENTS_DESCRIPTION = 'No agents are selected, so nothing is being read.'
const NOTHING_FOUND_DESCRIPTION = 'The scan finished and found nothing in the selected agents’ folders.'
const NORMAL_DESCRIPTION =
  'Every skill, plugin and MCP entry Harnspace can see, counted across the agents you selected.'

// The cards count Installations, not resources, so they cannot reuse
// `RESOURCE_KIND_PLURALS`: "Skills" would read as a count of skills.
const KIND_LABELS: Readonly<Record<ResourceKind, string>> = {
  skill: 'Skill installations',
  plugin: 'Plugin installations',
  mcp: 'MCP entries',
}

const KIND_ICONS: Readonly<Record<ResourceKind, Component>> = {
  skill: FileText,
  plugin: Box,
  mcp: Network,
}

interface DegradationStyle {
  readonly label: string
  readonly tone: 'broken' | 'drifted'
}

const DEGRADATION_STYLES: Readonly<Record<KindDegradationState, DegradationStyle>> = {
  unreadable: { label: 'Unreadable', tone: 'broken' },
  partial: { label: 'Partial', tone: 'drifted' },
}

interface NoticePanel {
  readonly kind: 'notice'
  readonly message: string
}

interface EmptyPanel {
  readonly kind: 'empty'
  readonly variant: 'no-agents' | 'awaiting-scan' | 'none-available' | 'nothing-found'
  readonly icon: Component
  readonly title: string
  readonly message: string
  readonly folders: readonly string[]
  readonly action: { readonly label: string; readonly to?: string }
}

type Panel = NoticePanel | EmptyPanel

interface Presentation {
  readonly description: string
  readonly countsKnown: boolean
  readonly countCaption: string
  readonly availability: string | number
  readonly availabilityCaption: string
  readonly panel?: Panel
}

const selectedFolders = computed(() =>
  selectedAgentRootFolders(store.state?.adapters ?? [], store.state?.settings.agentSelection ?? []),
)

const degradations = computed(() => kindDegradations(store.agents))

/**
 * `store.counts` sums every scanned agent, which is what the awaiting-scan state
 * keeps from the last scan. Once availability is known the card claims the
 * selected agents, so it counts only their rows.
 */
const countTotals = computed<Readonly<Record<ResourceKind, number>>>(() => {
  const kind = store.agents.summary.kind
  if (kind !== 'some' && kind !== 'none-available') return store.counts

  const selected = store.agents.agents.filter((agent) => agent.isSelected)
  return {
    skill: selected.reduce((sum, agent) => sum + agent.counts.skill, 0),
    plugin: selected.reduce((sum, agent) => sum + agent.counts.plugin, 0),
    mcp: selected.reduce((sum, agent) => sum + agent.counts.mcp, 0),
  }
})

// An unreadable kind's zero is unknown, not an empty inventory.
const isInventoryEmpty = computed(
  () =>
    RESOURCE_KINDS.every((kind) => degradations.value[kind].length === 0) &&
    RESOURCE_KINDS.every((kind) => countTotals.value[kind] === 0),
)

/**
 * One table for the five states, like the prototype's `STATE_FACTS`: the tab in
 * `dashboard-ux.md` is read top to bottom, and a sixth state is one row here
 * rather than five edits that can disagree.
 */
const presentation = computed<Presentation>(() => {
  switch (store.agents.summary.kind) {
    case 'no-scan': {
      const { available, selected } = store.agents.summary
      const isAvailabilityUnknown = store.agents.agents.some((agent) => agent.isSelected && agent.isAvailable === null)
      return {
        description: 'Nothing has been read yet. The first scan fills the counts in.',
        countsKnown: false,
        countCaption: 'no scan has finished',
        availability: isAvailabilityUnknown ? UNKNOWN_COUNT : available,
        availabilityCaption: isAvailabilityUnknown ? 'not known yet' : `${available} of ${selected} selected`,
        panel: {
          kind: 'notice',
          message: isAvailabilityUnknown
            ? 'No scan has finished yet. Counts and availability are unknown until one does; the first scan fills them in.'
            : 'No scan has finished yet. Counts are unknown until one does; availability is checked from the agents’ folders.',
        },
      }
    }
    case 'none-selected':
      return {
        description: NO_AGENTS_DESCRIPTION,
        countsKnown: false,
        countCaption: 'no agents selected',
        availability: UNKNOWN_COUNT,
        availabilityCaption: 'no agents selected',
        panel: {
          kind: 'empty',
          variant: 'no-agents',
          icon: Bot,
          title: 'No agents are selected',
          message: 'Nothing is being read. Choose at least one agent, and the next scan fills these counts in.',
          folders: [],
          action: { label: 'Settings → Agents', to: SHIPPED_ROUTE_PATHS.settingsAgents },
        },
      }
    case 'awaiting-scan': {
      const { available, selected } = store.agents.summary
      const checked = store.agents.agents.filter((agent) => agent.isSelected && agent.isAvailable !== null).length
      return {
        description:
          'The selection changed after the last scan. Some selected agents have no live folder check, so their availability is unknown.',
        countsKnown: true,
        countCaption: 'from the last scan',
        availability: available,
        availabilityCaption: `${checked} of ${selected} selected checked`,
        panel: {
          kind: 'empty',
          variant: 'awaiting-scan',
          icon: RefreshCw,
          title: 'Waiting for the next scan',
          message:
            'The agents you selected have no live folder check for at least one of them. Counts still stand from the last scan; availability is checked from the agents’ folders, so the unchecked folders stay unknown.',
          folders: [],
          action: { label: 'Rescan' },
        },
      }
    }
    case 'none-available':
      return {
        description: 'None of the selected agents’ folders were found on this Mac.',
        countsKnown: true,
        countCaption: 'none of the selected agents were found',
        availability: 0,
        availabilityCaption: 'none were found',
        panel: {
          kind: 'empty',
          variant: 'none-available',
          icon: FolderX,
          title: 'None of the selected agents were found',
          message: 'Harnspace looked in these folders and found none of them:',
          folders: selectedFolders.value,
          action: { label: 'Rescan' },
        },
      }
    case 'some': {
      const { available, selected } = store.agents.summary
      const state = {
        description: isInventoryEmpty.value ? NOTHING_FOUND_DESCRIPTION : NORMAL_DESCRIPTION,
        countsKnown: true,
        countCaption: `across ${selected} selected agents`,
        availability: available,
        availabilityCaption: `${available} of ${selected} selected`,
      }
      if (!isInventoryEmpty.value) return state
      return {
        ...state,
        panel: {
          kind: 'empty',
          variant: 'nothing-found',
          icon: FolderSearch,
          title: 'Nothing found',
          message: 'No skills, plugins or MCP entries were found. Harnspace read:',
          folders: selectedFolders.value,
          action: { label: 'Rescan' },
        },
      }
    }
  }
})

const countTexts = computed<Readonly<Record<ResourceKind, string | number>>>(() => ({
  skill: presentation.value.countsKnown ? countTotals.value.skill : UNKNOWN_COUNT,
  plugin: presentation.value.countsKnown ? countTotals.value.plugin : UNKNOWN_COUNT,
  mcp: presentation.value.countsKnown ? countTotals.value.mcp : UNKNOWN_COUNT,
}))

// Named so the template narrows it through the two panel branches.
const panel = computed(() => presentation.value.panel)

const degradationMessage = (issue: KindDegradation, kind: ResourceKind): string => {
  const noun = RESOURCE_KIND_NOUNS[kind]
  const reason = issue.problemCode === undefined ? '' : ` ${sourceProblemCodeCopy(issue.problemCode, kind)}`
  if (issue.state === 'unreadable') {
    return `Could not read ${issue.agentName}’s ${noun} source.${reason} That kind is unknown, not empty, and the count is only what was read.`
  }

  return `Only part of ${issue.agentName}’s ${noun} source was read, so the count may be incomplete.${reason}`
}

const reveal = (issue: KindDegradation): void => {
  if (issue.sourceId === undefined) return
  void revealInFinder({ kind: 'source', agentId: issue.agentId, sourceId: issue.sourceId })
}

const rescan = (): void => {
  void store.startScan()
}

const recoveryAttentionCount = computed(() =>
  store.attention.kind === 'conditions' ? (store.attention.recoveryRows?.length ?? 0) : 0,
)

// A failed rollback must not be hidden by an empty-inventory state: the two
// surfaces answer different questions and neither suppresses the other.
const attentionCount = computed(() =>
  store.attention.kind === 'conditions' ? store.attention.rows.length + recoveryAttentionCount.value : 0,
)
</script>
