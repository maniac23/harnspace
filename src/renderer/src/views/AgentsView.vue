<template>
  <main class="flex min-h-0 flex-1 flex-col bg-canvas" data-testid="agents">
    <div class="flex w-full flex-col gap-4 px-8 pt-8 pb-12">
      <PageHeader title="Agents">
        <template #breadcrumbs>
          <span>Inventory</span>
          <span class="px-1.5" aria-hidden="true">›</span>
          <span>Agents</span>
        </template>
        <template #description>{{ description }}</template>
        <template #actions>
          <Pill
            :variant="isFresh ? 'ok' : 'neutral'"
            size="md"
            dot
            class="h-7 gap-2 px-3.5"
            data-testid="agents-freshness"
          >
            {{ freshness }}
          </Pill>
          <Button
            variant="secondary"
            size="lg"
            :disabled="store.isScanning"
            data-testid="agents-rescan"
            @click="rescan"
          >
            <RefreshCw :size="16" :stroke-width="1.5" aria-hidden="true" />
            Rescan
          </Button>
        </template>
      </PageHeader>

      <div
        v-if="store.isScanning"
        role="status"
        class="flex flex-wrap items-center gap-3"
        data-testid="agents-scanning"
      >
        <p class="text-small text-ink-muted">
          <span class="font-medium text-ink">Scanning…</span>
          the cards below are from the last completed scan.
        </p>
        <ProgressBar class="w-40" />
        <span class="font-mono text-caption text-ink-subtle">{{ progressLabel }}</span>
      </div>

      <!-- The zero state qualifies every card below it, so it sits above them
           and the cards stay: absent agents are a fact the screen still shows. -->
      <EmptyState v-if="zeroState !== undefined" data-testid="agents-zero" :data-zero-state="store.agents.summary.kind">
        <template #icon>
          <Bot :size="20" :stroke-width="1.5" aria-hidden="true" />
        </template>
        <template #title>{{ zeroState.title }}</template>
        <template #description>
          <span>{{ zeroState.description }}</span>
          <span
            v-if="zeroState.folders.length > 0"
            class="mt-2 flex flex-col gap-y-0.5 font-mono text-caption text-ink-subtle"
          >
            <span v-for="folder in zeroState.folders" :key="folder">{{ folder }}</span>
          </span>
        </template>
        <template #action>
          <Button v-if="zeroState.action.to !== undefined" as-child variant="secondary" size="sm">
            <RouterLink :to="zeroState.action.to" data-testid="agents-zero-action">{{
              zeroState.action.label
            }}</RouterLink>
          </Button>
          <Button
            v-else
            variant="secondary"
            size="sm"
            :disabled="store.isScanning"
            data-testid="agents-zero-action"
            @click="rescan"
          >
            {{ zeroState.action.label }}
          </Button>
        </template>
      </EmptyState>

      <div class="flex w-full flex-col gap-4" data-testid="agents-list">
        <Card
          v-for="{ agent, display } in agents"
          :key="agent.agentId"
          data-testid="agent-row"
          :data-agent-id="agent.agentId"
          :data-availability="display"
        >
          <div class="flex flex-col gap-4">
            <header class="flex items-center gap-3">
              <IconTile size="md" tone="raised">
                <AgentMark :agent="agent.agentId" :size="16" />
              </IconTile>
              <div class="min-w-0 flex-1">
                <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <h2 class="text-title-3 text-ink" data-testid="agent-name">{{ agent.name }}</h2>
                  <Pill
                    :variant="display === 'available' ? 'ok' : 'neutral'"
                    :dot="display === 'available'"
                    size="md"
                    :title="AVAILABILITY_TITLES[display]"
                    data-testid="agent-availability"
                    :data-availability="display"
                  >
                    <CircleHelp v-if="display === 'unknown'" :size="14" :stroke-width="1.5" aria-hidden="true" />
                    {{ AGENT_AVAILABILITY_LABELS[display] }}
                  </Pill>
                  <!-- Verified is the silent default; only an unverified adapter
                       carries a label, so Cursor never reads as a proven peer. -->
                  <Pill
                    v-if="agent.verification.status === 'unverified'"
                    variant="neutral"
                    size="md"
                    data-testid="agent-verification"
                    :data-verification="agent.verification.status"
                  >
                    {{ AGENT_VERIFICATION_LABELS[agent.verification.status] }}
                  </Pill>
                </div>
              </div>
            </header>

            <p
              v-if="agentVerificationNote(agent.verification) !== undefined"
              class="text-caption text-ink-muted"
              data-testid="agent-verification-note"
            >
              {{ agentVerificationNote(agent.verification) }}
            </p>

            <div class="flex flex-col gap-3">
              <!-- The capability matrix states, per kind, what Harnspace may do,
                   including a kind the adapter does not read. -->
              <dl
                class="grid grid-cols-3 gap-px overflow-hidden rounded-md border border-border bg-border"
                data-testid="agent-capability-matrix"
              >
                <div
                  v-for="kind in RESOURCE_KINDS"
                  :key="kind"
                  class="flex flex-col gap-0.5 bg-surface px-3 py-2"
                  :data-kind="kind"
                  :data-capability="agent.capabilities[kind]"
                >
                  <dt class="text-caption text-ink-subtle">{{ RESOURCE_KIND_PLURALS[kind] }}</dt>
                  <dd class="text-small text-ink">{{ AGENT_CAPABILITY_LABELS[agent.capabilities[kind]] }}</dd>
                </div>
              </dl>

              <!-- The read-only skills sentence sits with the matrix, where the
                   install target and Remove absences it explains are stated. -->
              <p
                v-if="readOnlySkillReason(agent) !== undefined"
                class="text-caption text-ink-subtle"
                data-testid="agent-install-capability"
              >
                {{ readOnlySkillReason(agent) }}
              </p>
              <section
                v-for="group in agent.groups"
                :key="group.kind"
                class="border-t border-border pt-3 first:border-t-0 first:pt-0"
                :data-testid="`agent-kind-${group.kind}`"
                :data-kind="group.kind"
              >
                <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <h3 class="ds-overline">{{ group.plural }}</h3>
                  <span class="text-small tabular-nums text-ink-subtle">
                    <span :data-testid="`agent-count-${group.kind}`">{{ countText(agent, group) }}</span>
                    <template v-if="countSuffix(agent, group) !== ''">{{ countSuffix(agent, group) }}</template>
                  </span>
                  <StatusLabel
                    v-if="group.state === 'unreadable' || group.state === 'partial'"
                    :tone="group.state === 'unreadable' ? 'broken' : 'drifted'"
                    icon="warning"
                  >
                    {{ group.state === 'unreadable' ? 'Unreadable' : 'Partial' }}
                  </StatusLabel>
                  <StatusLabel v-if="group.broken !== undefined" tone="broken" icon="warning">
                    {{ group.broken.count }} Broken
                  </StatusLabel>
                </div>

                <!-- Read-only plugins and MCP stay explained in place; the
                     skills sentence is above, with the install/Remove absences. -->
                <p
                  v-if="group.kind !== 'skill' && group.readOnlyReason !== undefined"
                  class="mt-1 text-caption text-ink-subtle"
                >
                  {{ group.readOnlyReason }}
                </p>

                <div
                  v-if="group.state === 'unreadable' || group.state === 'partial'"
                  class="mt-2 flex items-center gap-2 border-l px-3 py-2 text-small text-ink-muted"
                  :class="
                    group.state === 'unreadable'
                      ? 'border-status-broken bg-surface-raised'
                      : 'border-status-drifted bg-surface-raised'
                  "
                  data-testid="agent-kind-degraded"
                >
                  <TriangleAlert
                    :size="14"
                    :stroke-width="1.5"
                    class="shrink-0"
                    :class="group.state === 'unreadable' ? 'text-status-broken' : 'text-status-drifted'"
                    aria-hidden="true"
                  />
                  <span class="min-w-0 flex-1">{{ degradationCopy(agent, group) }}</span>
                  <RevealButton
                    v-if="group.degradedSource !== undefined"
                    label="Reveal in Finder"
                    variant="secondary"
                    size="sm"
                    class="shrink-0"
                    data-testid="agent-kind-degraded-reveal"
                    @click="reveal(agent.agentId, group.degradedSource.sourceId)"
                  />
                </div>

                <p v-if="group.broken !== undefined" class="mt-1 text-small text-ink-muted">{{ group.broken.note }}</p>

                <ul class="mt-1.5">
                  <li
                    v-for="path in group.paths"
                    :key="path.sourceId"
                    class="flex min-h-7 items-center gap-3"
                    data-testid="agent-source"
                  >
                    <code
                      class="min-w-0 flex-1 break-all font-mono text-mono text-ink-muted"
                      :title="path.path"
                      data-testid="agent-path"
                    >
                      {{ path.path }}
                    </code>
                    <span class="text-caption text-ink-subtle">{{ path.role }}</span>
                    <span
                      v-if="isUnreadablePath(group, path)"
                      class="text-caption text-status-broken"
                      data-testid="agent-source-unreadable"
                    >
                      not read
                    </span>
                    <RevealButton
                      label="Reveal"
                      variant="ghost"
                      size="sm"
                      data-testid="agent-reveal"
                      @click="reveal(agent.agentId, path.sourceId)"
                    />
                  </li>
                </ul>
              </section>
            </div>
          </div>
        </Card>
      </div>
    </div>
  </main>
</template>

<script setup lang="ts">
import { Bot, CircleHelp, RefreshCw, TriangleAlert } from '@lucide/vue'
import { computed } from 'vue'
import { RouterLink } from 'vue-router'

import type { AgentId } from '../../../shared/agents'
import { RESOURCE_KINDS } from '../../../shared/scan'
import { revealInFinder } from '../bridge/client'
import AgentMark from '../components/AgentMark/AgentMark.vue'
import RevealButton from '../components/RevealButton/RevealButton.vue'
import Button from '../components/ui/Button/Button.vue'
import Card from '../components/ui/Card/Card.vue'
import EmptyState from '../components/ui/EmptyState/EmptyState.vue'
import IconTile from '../components/ui/IconTile/IconTile.vue'
import PageHeader from '../components/ui/PageHeader/PageHeader.vue'
import Pill from '../components/ui/Pill/Pill.vue'
import ProgressBar from '../components/ui/ProgressBar/ProgressBar.vue'
import StatusLabel from '../components/ui/StatusLabel/StatusLabel.vue'
import { useScanFreshness } from '../composables/useScanFreshness'
import {
  type AgentDisplayState,
  type AgentKindGroup,
  type AgentRow,
  type AgentSourcePath,
  agentDisplayName,
  agentDisplayStateOf,
  agentVerificationNote,
  AGENT_AVAILABILITY_LABELS,
  AGENT_CAPABILITY_LABELS,
  AGENT_VERIFICATION_LABELS,
  selectedAgentRootFolders,
} from '../derive/agents'
import { sourceProblemCodeCopy } from '../derive/problem-copy'
import { RESOURCE_KIND_PLURALS } from '../derive/resource-kinds'
import { SHIPPED_ROUTE_PATHS } from '../routes'
import { useAppStateStore } from '../stores/app-state'

/**
 * The Agents screen: one card per agent in registry order, each whole on its
 * own — availability, capability per kind and every source. The zero state is
 * the only thing above the cards; there is no filter, no sorting and no
 * selection control, because selection lives in Settings → Agents.
 */
const store = useAppStateStore()
const scanFreshness = useScanFreshness({ whileScanning: 'last-scan' })

const AVAILABILITY_TITLES: Readonly<Record<AgentDisplayState, string>> = {
  available: 'The last scan found this agent’s own folder.',
  unavailable: 'The last scan looked for this agent and found no folder.',
  unknown: 'No completed scan has observed this agent; unknown is not unavailable.',
  'not-selected': 'This agent is not selected, so it is not being read. Its counts are from the last scan.',
}

interface ZeroAction {
  readonly label: string
  readonly to?: string
}

interface ZeroState {
  readonly title: string
  readonly description: string
  readonly folders: readonly string[]
  readonly action: ZeroAction
}

const selectedFolders = computed(() =>
  selectedAgentRootFolders(store.state?.adapters ?? [], store.state?.settings.agentSelection ?? []),
)

const freshness = computed(() =>
  store.agents.summary.kind === 'none-selected' ? 'No agents selected' : scanFreshness.value,
)

const isFresh = computed(
  () => store.agents.summary.kind !== 'none-selected' && store.state?.scan !== null && store.state?.scan !== undefined,
)

const description = computed(() => {
  switch (store.agents.summary.kind) {
    case 'no-scan':
      return 'The paths come from the app itself. Availability is checked from each agent’s folder; counts arrive with the first scan.'
    case 'none-selected':
      return 'No agents are selected, so nothing is being read. Choose agents in Settings → Agents.'
    case 'awaiting-scan':
      return 'The selected agents’ folders have not been checked yet, so their availability is unknown — not unavailable.'
    case 'none-available':
      return 'None of the selected agents’ folders were found on this Mac.'
    case 'some':
      return 'One card per agent in registry order. Availability is the live folder check; capability is what Harnspace may read or write.'
  }
})

const zeroState = computed<ZeroState | undefined>(() => {
  switch (store.agents.summary.kind) {
    case 'no-scan':
      return {
        title: 'No scan has finished yet',
        description:
          'The paths below come from the app itself. Availability is the live folder check; counts arrive with the first scan.',
        folders: [],
        action: { label: 'Rescan' },
      }
    case 'none-selected':
      return {
        title: 'No agents are selected',
        description:
          'Harnspace reads only the agents you select, so nothing is read while the cards keep the last scan’s counts and say Not selected.',
        folders: [],
        action: { label: 'Settings → Agents', to: SHIPPED_ROUTE_PATHS.settingsAgents },
      }
    case 'awaiting-scan':
      return {
        title: 'Waiting for the next scan',
        description:
          'The selected agents have not been observed yet, so until a scan reads them their availability is unknown — not unavailable — and the paths below are where it will look.',
        folders: [],
        action: { label: 'Rescan' },
      }
    case 'none-available':
      return {
        title: 'None of the selected agents were found',
        description:
          'Harnspace looked for the selected agents at their usual user-level folders on this Mac, so launch one once and rescan; the paths below are where it will look.',
        folders: selectedFolders.value,
        action: { label: 'Rescan' },
      }
    case 'some':
      return undefined
  }
})

const agents = computed(() => store.agents.agents.map((agent) => ({ agent, display: agentDisplayStateOf(agent) })))

const progressLabel = computed(() => {
  const progress = store.scanProgress
  if (progress === null) return ''
  return `${agentDisplayName(store.state?.adapters ?? [], progress.agentId)} · ${progress.sourceId}`
})

const isUnknownCount = (agent: AgentRow): boolean => agent.isAvailable === null

const readOnlySkillReason = (agent: AgentRow): string | undefined =>
  agent.groups.find((group) => group.kind === 'skill')?.readOnlyReason

const countText = (agent: AgentRow, group: AgentKindGroup): string =>
  isUnknownCount(agent) ? '—' : String(group.count)

const countSuffix = (agent: AgentRow, group: AgentKindGroup): string => {
  if (isUnknownCount(agent)) return ''
  return group.count === 1 ? ' installation' : ' installations'
}

const degradationCopy = (agent: AgentRow, group: AgentKindGroup): string => {
  const source = group.degradedSource
  const count = countText(agent, group)
  const reason = source === undefined ? '' : ` ${sourceProblemCodeCopy(source.problemCode, group.kind)}`

  if (group.state === 'unreadable') {
    return source === undefined
      ? `This kind could not be read, so it is unknown, not empty: ${count} is what the scan could read.`
      : `Could not read ${source.path}.${reason} This kind is unknown, not empty: ${count} is what the scan could read.`
  }
  return source === undefined
    ? 'Only part of this kind could be read, so this count may be missing resources.'
    : `Only part of ${source.path} could be read, so this count may be missing resources.${reason}`
}

const isUnreadablePath = (group: AgentKindGroup, path: AgentSourcePath): boolean =>
  group.state === 'unreadable' && (path.isUnreadable || group.degradedSource?.sourceId === path.sourceId)

const rescan = (): void => {
  void store.startScan()
}

const reveal = (agentId: AgentId, sourceId: string): void => {
  void revealInFinder({ kind: 'source', agentId, sourceId })
}
</script>
