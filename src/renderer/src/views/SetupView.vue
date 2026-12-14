<template>
  <main class="flex min-h-0 flex-1 flex-col bg-canvas" data-testid="setup" :data-step="step">
    <div class="mx-auto flex w-full max-w-3xl flex-col gap-6 px-8 pt-8 pb-12">
      <PageHeader>
        <template #breadcrumbs>
          <span>Setup</span>
          <span class="px-1.5" aria-hidden="true">›</span>
          <span data-testid="setup-step-count">Step {{ step }} of {{ SETUP_STEP_COUNT }}</span>
        </template>
        <template #title>
          <span ref="heading" tabindex="-1" data-testid="setup-title">{{ SETUP_STEP_TITLES[step] }}</span>
        </template>
        <template #description>{{ STEP_REASONS[step] }}</template>
        <template #actions>
          <Button
            variant="ghost"
            class="ds-no-drag"
            data-testid="setup-skip"
            title="Skip setup — the same end state as finishing"
            @click="finish"
          >
            Skip setup
          </Button>
        </template>
      </PageHeader>

      <Notice v-if="isReEntry" tone="neutral" data-testid="setup-re-entry">
        <span class="font-medium">Setup is running again from Settings → About.</span>
        Finishing or skipping changes only the completion flag: the last scan, agent selection, theme, index and backups
        are all kept. Nothing is deleted.
      </Notice>

      <p
        v-if="error !== undefined"
        class="rounded-card border border-border bg-surface px-4 py-2.5 text-small text-status-broken"
        role="alert"
        data-testid="setup-error"
      >
        {{ error }}
      </p>

      <SetupStepRail :step="step" />

      <section
        v-if="step === 1"
        class="flex flex-col gap-4"
        aria-label="What Harnspace reads"
        data-testid="setup-step-disclosure"
      >
        <Notice tone="neutral" data-testid="setup-disclosure-before">
          Nothing has been read yet. These are the folders Harnspace will read; the last step is the first pass that
          opens them.
        </Notice>

        <p class="text-small text-ink-muted">
          Available means the agent’s own folder exists; checking that reads no file. Every source is listed, including
          the folders one agent shares with another.
        </p>

        <div class="flex flex-col gap-4" data-testid="setup-agent-list">
          <Card
            v-for="agent in store.agents.agents"
            :key="agent.agentId"
            data-testid="setup-agent"
            :data-agent-id="agent.agentId"
            :data-availability="agentAvailabilityOf(agent)"
          >
            <div class="flex flex-col gap-4">
              <header class="flex items-start gap-3">
                <IconTile size="md" tone="raised">
                  <AgentMark :agent="agent.agentId" :size="16" />
                </IconTile>
                <div class="min-w-0 flex-1">
                  <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <h2 class="text-title-3 text-ink" data-testid="setup-agent-name">{{ agent.name }}</h2>
                    <Pill
                      :variant="availabilityVariant(agent)"
                      :dot="isAvailable(agent)"
                      size="md"
                      data-testid="setup-agent-availability"
                      :data-availability="agentAvailabilityOf(agent)"
                    >
                      {{ AGENT_AVAILABILITY_LABELS[agentAvailabilityOf(agent)] }}
                    </Pill>
                    <Pill
                      v-if="agent.verification.status === 'unverified'"
                      variant="neutral"
                      size="md"
                      data-testid="setup-agent-verification"
                      :data-verification="agent.verification.status"
                    >
                      {{ AGENT_VERIFICATION_LABELS[agent.verification.status] }}
                    </Pill>
                  </div>
                  <p class="mt-1 font-mono text-caption break-all text-ink-subtle">{{ rootPathsOf(agent.agentId) }}</p>
                  <p
                    v-if="agentVerificationNote(agent.verification) !== undefined"
                    class="mt-1 text-caption text-ink-muted"
                    data-testid="setup-agent-verification-note"
                  >
                    {{ agentVerificationNote(agent.verification) }}
                  </p>
                </div>
              </header>

              <div class="flex flex-col gap-3">
                <section v-for="group in agent.groups" :key="group.kind">
                  <h3 class="ds-overline">{{ group.plural }}</h3>
                  <ul class="mt-1.5">
                    <li
                      v-for="path in group.paths"
                      :key="path.sourceId"
                      class="flex min-h-7 items-center gap-3"
                      data-testid="setup-agent-path"
                    >
                      <code class="min-w-0 flex-1 font-mono text-mono break-all text-ink-muted" :title="path.path">
                        {{ path.path }}
                      </code>
                      <span class="text-caption text-ink-subtle">{{ roleLabel(path.role) }}</span>
                      <span
                        v-if="path.isUnreadable"
                        class="text-caption text-status-broken"
                        data-testid="setup-path-unreadable"
                      >
                        Not readable
                      </span>
                      <RevealButton
                        label="Reveal"
                        variant="ghost"
                        size="sm"
                        :aria-label="`Reveal ${path.path} in Finder`"
                        data-testid="setup-path-reveal"
                        @click="reveal(agent.agentId, path.sourceId)"
                      />
                    </li>
                  </ul>
                </section>
              </div>
            </div>
          </Card>
        </div>

        <p class="text-small text-ink-muted" data-testid="setup-log-disclosure">
          Harnspace keeps one local log at
          <code class="font-mono text-mono text-ink-subtle">~/Library/Logs/Harnspace</code>, and nothing leaves this
          Mac: no telemetry, no update check, no remote asset. An unreadable folder is reported on the Agents screen
          with Reveal in Finder rather than asked about with a system permission dialog.
        </p>
      </section>

      <section
        v-else-if="step === 2"
        class="flex flex-col gap-4"
        aria-label="Agents to scan"
        data-testid="setup-step-agents"
      >
        <p class="text-body text-ink-muted">
          Every available agent starts selected. A deselected agent contributes nothing to any count and is never read;
          this is a filter, not a migration, and it can be changed later in Settings → Agents.
        </p>

        <fieldset class="flex flex-col gap-3">
          <legend class="sr-only">Agents to scan</legend>
          <label
            v-for="agent in store.agents.agents"
            :key="agent.agentId"
            class="flex items-start gap-4 rounded-card border border-border bg-surface p-5"
            :class="isUnavailable(agent) ? 'opacity-60' : ''"
            data-testid="setup-agent-choice"
            :data-agent-id="agent.agentId"
            :data-availability="agentAvailabilityOf(agent)"
          >
            <input
              type="checkbox"
              class="mt-0.5 size-4 accent-accent"
              :checked="isChecked(agent)"
              :disabled="isUnavailable(agent)"
              data-testid="setup-agent-toggle"
              @change="toggleAgent(agent.agentId, $event)"
            />
            <span class="flex min-w-0 flex-1 flex-col gap-1">
              <span class="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span class="text-base-medium text-ink" data-testid="setup-agent-choice-name">{{ agent.name }}</span>
                <Pill
                  :variant="availabilityVariant(agent)"
                  :dot="isAvailable(agent)"
                  data-testid="setup-agent-choice-availability"
                  :data-availability="agentAvailabilityOf(agent)"
                >
                  {{ AGENT_AVAILABILITY_LABELS[agentAvailabilityOf(agent)] }}
                </Pill>
                <Pill
                  v-if="agent.verification.status === 'unverified'"
                  variant="neutral"
                  data-testid="setup-agent-choice-verification"
                  :data-verification="agent.verification.status"
                >
                  {{ AGENT_VERIFICATION_LABELS[agent.verification.status] }}
                </Pill>
              </span>
              <code class="font-mono text-mono break-all text-ink-subtle" data-testid="setup-agent-choice-path">
                {{ rootPathsOf(agent.agentId) }}
              </code>
              <span
                v-if="agentVerificationNote(agent.verification) !== undefined"
                class="text-caption text-ink-muted"
                data-testid="setup-agent-choice-verification-note"
              >
                {{ agentVerificationNote(agent.verification) }}
              </span>
              <span v-if="isUnavailable(agent)" class="text-caption text-ink-subtle">
                No folder at {{ rootPathsOf(agent.agentId) }}; there is nothing to read.
              </span>
            </span>
          </label>
        </fieldset>

        <Notice v-if="hasNoAvailableAgents" tone="neutral" data-testid="setup-no-agents">
          None of the five agents were found on this Mac. You can still finish: the Dashboard explains the empty
          inventory, and launching an agent once followed by a rescan is enough to bring it in.
        </Notice>
      </section>

      <section v-else-if="step === 3" class="flex flex-col gap-4" aria-label="Theme" data-testid="setup-step-theme">
        <p class="text-body text-ink-muted">
          System follows the appearance macOS reports and changes with it; Light and Dark stay fixed.
        </p>

        <fieldset class="flex flex-col gap-3">
          <legend class="sr-only">Appearance</legend>
          <label
            v-for="option in THEME_OPTIONS"
            :key="option.value"
            class="flex items-start gap-4 rounded-card border border-border bg-surface p-5"
            data-testid="setup-theme-option"
            :data-theme-value="option.value"
          >
            <input
              type="radio"
              name="setup-theme"
              class="mt-0.5 size-4 accent-accent"
              :value="option.value"
              :checked="store.theme === option.value"
              data-testid="setup-theme-choice"
              @change="chooseTheme(option.value)"
            />
            <span class="flex flex-col gap-1">
              <span class="text-base-medium text-ink">{{ option.label }}</span>
              <span class="text-small text-ink-subtle">{{ option.description }}</span>
            </span>
          </label>
        </fieldset>

        <p class="text-caption text-ink-subtle">
          Setup records this preference with the completion flag. It writes no agent file and deletes nothing.
        </p>
      </section>

      <section v-else class="flex flex-col gap-4" aria-label="Initial scan" data-testid="setup-step-scan">
        <p class="text-body text-ink-muted">
          This is a full scan of the selected agents' sources. It reads files and writes nothing. Finishing is available
          even while it runs, and skipping it is never a worse end state than waiting.
        </p>

        <Notice v-if="showsNoAgentsNotice" tone="neutral" data-testid="setup-scan-no-agents">
          {{ noAgentsMessage }}
        </Notice>

        <Card v-else>
          <div class="flex flex-col gap-4" data-testid="setup-scan" :data-phase="scanPhase">
            <template v-if="scanPhase === 'scanning'">
              <div role="status" class="flex flex-col gap-1">
                <p class="text-base-medium text-ink" data-testid="setup-scan-scanning">Scanning…</p>
                <p class="font-mono text-mono text-ink-subtle" data-testid="setup-scan-progress">{{ progressLabel }}</p>
              </div>
              <ProgressBar class="w-40" />

              <ul v-if="agentScanRows.length > 0" class="flex flex-col gap-1.5" data-testid="setup-scan-agents">
                <li v-for="agent in agentScanRows" :key="agent.agentId" class="flex items-center justify-between gap-3">
                  <span class="text-small text-ink">{{ agent.name }}</span>
                  <Pill :variant="agent.state === 'read' ? 'ok' : 'neutral'" :dot="agent.state === 'reading'" size="sm">
                    {{ SCAN_STATE_LABELS[agent.state] }}
                  </Pill>
                </li>
              </ul>

              <p class="text-small text-ink-muted">
                Counts shown are from the last completed scan; a running scan replaces them when it finishes.
              </p>
              <SetupScanCounts :counts="scanCounts" />
              <div>
                <Button variant="secondary" size="sm" data-testid="setup-scan-cancel" @click="cancelScan">
                  Cancel scan
                </Button>
              </div>
            </template>

            <template v-else-if="scanPhase === 'idle'">
              <div class="flex flex-col gap-1">
                <p class="text-base-medium text-ink" data-testid="setup-scan-state">No scan has finished yet</p>
                <p class="text-small text-ink-muted">
                  The selected folders have not been read. A scan reads files and writes nothing.
                </p>
              </div>
              <SetupScanCounts :counts="scanCounts" />
              <div>
                <Button data-testid="setup-scan-start" @click="beginScan">Start scan</Button>
              </div>
            </template>

            <template v-else-if="scanPhase === 'failed'">
              <Notice tone="warning" data-testid="setup-scan-failure">
                <span class="font-medium">The scan failed.</span>
                {{ scanError }} Your selection and theme are kept — nothing you chose is lost.
                <template #action>
                  <Button variant="secondary" size="sm" data-testid="setup-scan-retry" @click="beginScan">
                    Retry scan
                  </Button>
                </template>
              </Notice>
              <p class="text-small text-ink-muted">
                Until a retry finishes, the Dashboard uses the last completed scan. You can still finish setup.
              </p>
              <SetupScanCounts :counts="scanCounts" />
            </template>

            <template v-else-if="scanPhase === 'cancelled'">
              <div class="flex flex-col gap-1">
                <p class="text-base-medium text-ink" data-testid="setup-scan-state">Scan cancelled</p>
                <p class="text-small text-ink-muted">{{ cancelledDescription }}</p>
              </div>
              <SetupScanCounts :counts="scanCounts" />
              <div>
                <Button variant="secondary" size="sm" data-testid="setup-scan-again" @click="beginScan">
                  Scan again
                </Button>
              </div>
            </template>

            <template v-else>
              <div class="flex flex-col gap-1">
                <p class="text-base-medium text-ink" data-testid="setup-scan-state">{{ finishedTitle }}</p>
                <p class="text-small text-ink-muted">{{ finishedDescription }}</p>
              </div>

              <SetupScanCounts :counts="scanCounts" />

              <EmptyState v-if="isScanEmpty" data-testid="setup-scan-nothing">
                <template #icon>
                  <FolderSearch :size="20" :stroke-width="1.5" aria-hidden="true" />
                </template>
                <template #title>Nothing was found</template>
                <template #description>
                  The selected folders exist but hold no skills, plugins or MCP servers yet. Launching an agent once
                  followed by a rescan is enough to bring it in.
                </template>
                <template #action>
                  <Button variant="secondary" size="sm" data-testid="setup-scan-rescan" @click="beginScan">
                    Rescan
                  </Button>
                </template>
              </EmptyState>

              <div
                v-if="degradation !== null"
                class="flex flex-col gap-2 rounded-card border border-border bg-surface p-4"
                data-testid="setup-scan-unreadable"
              >
                <StatusLabel tone="broken" icon="warning">Not readable</StatusLabel>
                <p class="text-small text-ink-muted">
                  {{ degradation.agentName }}’s {{ RESOURCE_KIND_NOUNS[degradation.kind] }} could not be read:
                  {{ degradationMessage(degradation) }} The count is a dash, never zero, and the rest of the scan
                  stands.
                </p>
                <code v-if="degradation.path !== undefined" class="font-mono text-mono break-all text-ink-subtle">
                  {{ degradation.path }}
                </code>
                <RevealButton
                  v-if="degradation.sourceId !== undefined"
                  label="Reveal in Finder"
                  variant="secondary"
                  size="sm"
                  class="self-start"
                  data-testid="setup-scan-unreadable-reveal"
                  @click="revealDegradation"
                />
              </div>

              <div
                v-if="firstBrokenAttentionRow !== null"
                class="flex flex-col gap-2 rounded-card border border-border bg-surface p-4"
                data-testid="setup-scan-broken"
              >
                <StatusLabel tone="broken" icon="warning">Broken</StatusLabel>
                <p class="text-small text-ink-muted">
                  {{ firstBrokenAttentionRow.agentName }} · {{ firstBrokenAttentionRow.kindLabel }} ·
                  <span class="font-medium text-ink">{{ firstBrokenAttentionRow.name }}</span>
                </p>
                <p v-if="firstBrokenAttentionRow.problemMessage !== undefined" class="text-small text-ink-muted">
                  {{ firstBrokenAttentionRow.problemMessage }}
                </p>
                <code class="font-mono text-mono break-all text-ink-subtle">{{ firstBrokenAttentionRow.path }}</code>
                <p class="text-caption text-ink-subtle">
                  Broken does not block finishing Setup; it stays visible on Skills.
                </p>
              </div>

              <div v-if="!isScanEmpty">
                <Button variant="secondary" size="sm" data-testid="setup-scan-again" @click="beginScan">
                  Scan again
                </Button>
              </div>
            </template>
          </div>
        </Card>
      </section>

      <div class="flex flex-col gap-3 border-t border-border pt-5" data-testid="setup-actions">
        <Notice v-if="blockedReason !== null" tone="warning" data-testid="setup-blocked-reason">
          {{ blockedReason }}
        </Notice>

        <div class="flex items-center gap-3">
          <Button v-if="step > 1" variant="ghost" data-testid="setup-back" @click="goBack">Back</Button>
          <span class="flex-1" />
          <Button v-if="step < LAST_SETUP_STEP" :disabled="!canContinue" data-testid="setup-next" @click="goNext">
            Continue
          </Button>
          <Button v-else :disabled="isFinishing" data-testid="setup-finish" @click="finish">
            {{ isFinishing ? 'Finishing…' : 'Finish setup' }}
          </Button>
        </div>

        <p class="text-caption text-ink-subtle">
          Skip setup finishes with the same Dashboard as Finish setup, records the same completion, and keeps the
          choices already made.
        </p>
      </div>
    </div>
  </main>
</template>

<script setup lang="ts">
import { FolderSearch } from '@lucide/vue'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import type { AgentId } from '../../../shared/agents'
import type { Theme } from '../../../shared/ipc/state'
import { RESOURCE_KINDS, type ResourceKind, type SourceRole } from '../../../shared/scan'
import { completeSetup, revealInFinder, startScan, writeSettings } from '../bridge/client'
import AgentMark from '../components/AgentMark/AgentMark.vue'
import RevealButton from '../components/RevealButton/RevealButton.vue'
import SetupScanCounts from '../components/SetupScanCounts/SetupScanCounts.vue'
import SetupStepRail from '../components/SetupStepRail/SetupStepRail.vue'
import Button from '../components/ui/Button/Button.vue'
import Card from '../components/ui/Card/Card.vue'
import EmptyState from '../components/ui/EmptyState/EmptyState.vue'
import IconTile from '../components/ui/IconTile/IconTile.vue'
import Notice from '../components/ui/Notice/Notice.vue'
import PageHeader from '../components/ui/PageHeader/PageHeader.vue'
import Pill from '../components/ui/Pill/Pill.vue'
import ProgressBar from '../components/ui/ProgressBar/ProgressBar.vue'
import StatusLabel from '../components/ui/StatusLabel/StatusLabel.vue'
import {
  agentAvailabilityOf,
  agentDisplayName,
  agentVerificationNote,
  AGENT_AVAILABILITY_LABELS,
  AGENT_VERIFICATION_LABELS,
  hasNoAvailableAgents as surfaceHasNoAvailableAgents,
  kindDegradations,
  type AgentRow,
  type KindDegradation,
} from '../derive/agents'
import { sourceProblemCodeCopy } from '../derive/problem-copy'
import { RESOURCE_KIND_NOUNS } from '../derive/resource-kinds'
import {
  FIRST_SETUP_STEP,
  LAST_SETUP_STEP,
  parseSetupStep,
  SETUP_STEP_COUNT,
  SETUP_STEP_TITLES,
  SETUP_STEPS,
  STEP_REASONS,
  type SetupCounts,
  type SetupStep,
} from '../derive/setup'
import { THEME_OPTIONS } from '../derive/theme'
import { useAppStateStore } from '../stores/app-state'

/**
 * Setup is disclosure first: every folder, then the selection, then the theme,
 * then one scan. Skip ends it from any step and hands the same scanned state to
 * the Dashboard as Finish does; nothing here resets the index, deletes a backup
 * or writes an agent directory (`scope.md`, Setup).
 *
 * Nothing is read before this window exists. The first step discloses the
 * folders using the live directory probe alone, and the fourth step is the
 * first read a person can watch and stop; its counts are unknown (a dash) until
 * that scan finishes, and an unreadable source stays unknown rather than
 * becoming zero.
 */
const store = useAppStateStore()
const route = useRoute()
const router = useRouter()

const heading = ref<HTMLElement | null>(null)
const step = computed<SetupStep>(() => parseSetupStep(route.params.step) ?? FIRST_SETUP_STEP)
const isReEntry = computed(() => route.query.restart === '1')

const error = ref<string | undefined>()
const isFinishing = ref(false)

const selection = ref<AgentId[]>([])
const isFirstSetup = computed(() => store.state?.setupCompleted !== true)

watch(
  () => store.state?.settings.agentSelection,
  (value) => {
    if (!isFirstSetup.value) {
      selection.value = [...(value ?? [])]
      return
    }

    const unavailable = new Set(
      store.agents.agents.filter((agent) => agent.isAvailable === false).map((agent) => agent.agentId),
    )
    selection.value = [...(value ?? [])].filter((agentId) => !unavailable.has(agentId))
  },
  { immediate: true },
)

const rootPathsOf = (agentId: AgentId): string => {
  const descriptor = store.state?.adapters.find((candidate) => candidate.agentId === agentId)
  return descriptor === undefined ? 'No path is declared' : descriptor.rootPath.join(' · ')
}

const hasNoAvailableAgents = computed(() => surfaceHasNoAvailableAgents(store.agents))

const availableAgents = computed(() => store.agents.agents.filter((agent) => agent.isAvailable === true))

const blockedReason = computed<string | null>(() => {
  if (step.value !== 2) return null
  if (availableAgents.value.length === 0) return null
  if (availableAgents.value.some((agent) => selection.value.includes(agent.agentId))) return null

  return 'Select at least one agent to continue. With none selected there is nothing to read; Skip setup still finishes, and the Dashboard explains the zeroes.'
})

const canContinue = computed(() => blockedReason.value === null)

const isAvailable = (agent: AgentRow): boolean => agentAvailabilityOf(agent) === 'available'
const isUnavailable = (agent: AgentRow): boolean => agentAvailabilityOf(agent) === 'unavailable'

/**
 * The first Setup never checks an unavailable agent. Re-running Setup on a
 * completed install shows the stored truth instead, so a temporarily missing
 * folder cannot silently drop a preference the person already made.
 */
const isChecked = (agent: AgentRow): boolean =>
  selection.value.includes(agent.agentId) && (!isFirstSetup.value || !isUnavailable(agent))
const availabilityVariant = (agent: AgentRow): 'ok' | 'neutral' => (isAvailable(agent) ? 'ok' : 'neutral')

const roleLabel = (role: SourceRole): string => (role === 'native' ? 'Own folder' : 'Compatibility folder')

const reveal = (agentId: AgentId, sourceId: string): void => {
  void revealInFinder({ kind: 'source', agentId, sourceId })
}

const toggleAgent = async (agentId: AgentId, event: Event): Promise<void> => {
  const isChecked = (event.target as HTMLInputElement).checked
  const previous = selection.value
  selection.value = isChecked
    ? [...previous.filter((candidate) => candidate !== agentId), agentId]
    : previous.filter((candidate) => candidate !== agentId)

  error.value = undefined
  const reply = await writeSettings({ agentSelection: selection.value })
  if (reply.ok) return

  selection.value = previous
  error.value = 'That selection could not be saved. Try again.'
}

const chooseTheme = async (theme: Theme): Promise<void> => {
  error.value = undefined
  const reply = await writeSettings({ theme })
  if (!reply.ok) error.value = 'That theme could not be saved. Try again.'
}

const progress = computed(() => store.scanProgress)
const progressLabel = computed(() => {
  const current = progress.value
  if (current === null) return ''
  return `${agentDisplayName(store.state?.adapters ?? [], current.agentId)} · ${current.sourceId} · source ${current.index} of ${current.total}`
})

type ScanPhase = 'idle' | 'scanning' | 'failed' | 'cancelled' | 'finished'
type AgentScanState = 'read' | 'reading' | 'waiting'

interface AgentScanRow {
  readonly agentId: AgentId
  readonly name: string
  readonly state: AgentScanState
}

type ScanDegradation = KindDegradation & { readonly kind: ResourceKind }

const SCAN_STATE_LABELS: Readonly<Record<AgentScanState, string>> = {
  read: 'Read',
  reading: 'Reading',
  waiting: 'Waiting',
}

const isStarting = ref(false)
const isScanCancelled = ref(false)
const hasScanFailed = ref(false)
const scanError = ref('It could not be started. Try again.')

const hasScan = computed(() => store.state?.scan !== null && store.state?.scan !== undefined)

const scanPhase = computed<ScanPhase>(() => {
  if (hasScanFailed.value) return 'failed'
  if (isScanCancelled.value) return 'cancelled'
  if (store.isScanning || isStarting.value) return 'scanning'
  return hasScan.value ? 'finished' : 'idle'
})

const selectedReadableAgents = computed(() =>
  store.agents.agents.filter((agent) => agent.isSelected && agent.isAvailable === true),
)

const hasNoSelectedAgents = computed(() => selection.value.length === 0)
const showsNoAgentsNotice = computed(
  () => hasNoSelectedAgents.value || (hasScan.value && selectedReadableAgents.value.length === 0),
)
const noAgentsMessage = computed(() =>
  hasNoSelectedAgents.value
    ? 'No agents are selected, so there is nothing to scan. Finish setup or choose an agent on the previous step; the Dashboard explains the zeroes.'
    : 'None of the selected agents are readable, so there is nothing to scan. Finish setup or choose an agent on the previous step; the Dashboard explains the zeroes.',
)

const agentScanRows = computed<readonly AgentScanRow[]>(() => {
  const current = progress.value
  const agents = selectedReadableAgents.value
  if (current === null) return agents.map((agent) => ({ agentId: agent.agentId, name: agent.name, state: 'waiting' }))

  const currentIndex = agents.findIndex((agent) => agent.agentId === current.agentId)
  return agents.map((agent, index) => ({
    agentId: agent.agentId,
    name: agent.name,
    state: index < currentIndex ? 'read' : index === currentIndex ? 'reading' : 'waiting',
  }))
})

const degradations = computed(() => kindDegradations(store.agents))

const unreadableKinds = computed(
  () => new Set(RESOURCE_KINDS.filter((kind) => degradations.value[kind].some((row) => row.state === 'unreadable'))),
)

const scanCounts = computed<SetupCounts>(() => {
  const counts: Record<ResourceKind, number | null> = { ...store.counts }
  for (const kind of RESOURCE_KINDS) {
    if (!hasScan.value || unreadableKinds.value.has(kind)) counts[kind] = null
  }
  return counts
})

const degradation = computed<ScanDegradation | null>(() => {
  for (const kind of RESOURCE_KINDS) {
    const row = degradations.value[kind].find((candidate) => candidate.state === 'unreadable')
    if (row !== undefined) return { ...row, kind }
  }
  return null
})

const degradationMessage = (row: ScanDegradation): string =>
  row.problemCode === undefined ? 'This source could not be read.' : sourceProblemCodeCopy(row.problemCode, row.kind)

const revealDegradation = (): void => {
  const row = degradation.value
  if (row === null || row.sourceId === undefined) return
  reveal(row.agentId, row.sourceId)
}

const firstBrokenAttentionRow = computed(() => {
  const attention = store.attention
  if (attention.kind !== 'conditions') return null
  return attention.rows.find((row) => row.status === 'broken') ?? null
})

const isScanEmpty = computed(
  () => scanPhase.value === 'finished' && RESOURCE_KINDS.every((kind) => scanCounts.value[kind] === 0),
)

const finishedTitle = computed(() => {
  if (isScanEmpty.value) return 'Nothing found'
  if (degradation.value !== null) return 'Scan finished — one source unreadable'
  if (firstBrokenAttentionRow.value !== null) return 'Scan finished — one Broken installation'
  return 'Scan finished'
})

const finishedDescription = computed(() => {
  if (isScanEmpty.value) {
    return 'The scan read every selected folder and found nothing to inventory. Nothing on disk changed.'
  }
  if (degradation.value !== null) {
    return 'The rest of the scan landed. The unreadable source is named below with the folder to reveal.'
  }
  if (firstBrokenAttentionRow.value !== null) {
    return 'The rest of the scan landed. The Broken installation is named below; it does not block finishing Setup.'
  }
  return 'Counts are from this scan. Nothing on disk changed.'
})

const cancelledDescription = computed(() =>
  RESOURCE_KINDS.some((kind) => scanCounts.value[kind] !== null)
    ? 'The last completed scan is what the Dashboard will show. Nothing on disk changed.'
    : 'Nothing was read, so the Dashboard still explains that no scan has finished. Nothing on disk changed.',
)

const beginScan = async (): Promise<void> => {
  hasScanFailed.value = false
  isScanCancelled.value = false
  isStarting.value = true

  const reply = await startScan()
  if (reply.ok) return

  isStarting.value = false
  if (reply.error.code === 'conflict') return

  hasScanFailed.value = true
}

/**
 * `startScan` resolves before the first progress push. Keep the scanning phase
 * until the pass either moves the state revision or stops running, so the card
 * never flickers back to idle between the click and the work.
 */
watch(
  () => store.state?.revision,
  () => {
    isStarting.value = false
  },
)

watch(
  () => store.isScanning,
  (isScanningNow, isScanningBefore) => {
    if (isScanningNow) {
      hasScanFailed.value = false
      isScanCancelled.value = false
    }
    if (isScanningBefore && !isScanningNow && !isScanCancelled.value) isStarting.value = false
  },
)

watch(
  () => store.state?.scan,
  (scan) => {
    if (scan === null || scan === undefined) return
    hasScanFailed.value = false
    isScanCancelled.value = false
  },
)

const cancelScan = async (): Promise<void> => {
  const reply = await store.cancelScan()
  if (!reply.ok) return

  isStarting.value = false
  isScanCancelled.value = true
}

const goToStep = (target: SetupStep): void => {
  void router.push({ name: 'setup', params: { step: String(target) }, query: route.query })
}

const goNext = (): void => {
  if (!canContinue.value) return

  const next = SETUP_STEPS.find((candidate) => candidate === step.value + 1)
  if (next !== undefined) goToStep(next)
}

const goBack = (): void => {
  const previous = SETUP_STEPS.find((candidate) => candidate === step.value - 1)
  if (previous !== undefined) goToStep(previous)
}

/**
 * Completion is the one durable fact Setup records. It never deletes the index
 * or a backup, so re-running it from About is safe.
 */
const finish = async (): Promise<void> => {
  if (isFinishing.value) return

  error.value = undefined
  isFinishing.value = true

  if (isFirstSetup.value) {
    // A stored selection from an unfinished Setup can name an agent whose
    // folder has since disappeared. The first completion records only what
    // Setup showed. Re-running Setup on a completed install keeps the stored
    // preference, so a temporarily missing folder is not silently removed.
    const unavailable = new Set(
      store.agents.agents.filter((agent) => agent.isAvailable === false).map((agent) => agent.agentId),
    )
    const nextSelection = selection.value.filter((agentId) => !unavailable.has(agentId))
    const storedSelection = store.state?.settings.agentSelection ?? []
    if (
      nextSelection.length !== storedSelection.length ||
      nextSelection.some((id, index) => id !== storedSelection[index])
    ) {
      const written = await writeSettings({ agentSelection: nextSelection })
      if (!written.ok) {
        isFinishing.value = false
        error.value = 'That selection could not be saved. Try again.'
        return
      }
    }
  }

  const reply = await completeSetup()
  isFinishing.value = false

  if (!reply.ok) {
    error.value = 'Setup could not be recorded. Try again.'
    return
  }

  await router.replace({ name: 'dashboard' })
}

watch(step, () => {
  void nextTick(() => heading.value?.focus())
})

onMounted(() => {
  if (parseSetupStep(route.params.step) === null) {
    void router.replace({ name: 'setup', params: { step: String(FIRST_SETUP_STEP) }, query: route.query })
  }

  heading.value?.focus()
})
</script>
