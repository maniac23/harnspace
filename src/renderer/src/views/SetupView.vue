<template>
  <main class="flex min-h-screen flex-col bg-canvas" data-testid="setup" :data-step="step">
    <header
      class="flex h-(--ah-size-toolbar) shrink-0 items-center gap-(--ah-space-5) border-b border-border px-(--ah-space-6)"
    >
      <h1 ref="heading" tabindex="-1" class="text-title-3 text-text" data-testid="setup-title">
        {{ SETUP_STEP_TITLES[step] }}
      </h1>
      <span class="flex-1" />
      <p class="text-small text-text-subtle" data-testid="setup-step-count">
        Step {{ step }} of {{ SETUP_STEP_COUNT }}
      </p>
      <Button variant="ghost" size="sm" data-testid="setup-skip" @click="finish">Skip setup</Button>
    </header>

    <div class="mx-auto flex w-full max-w-3xl flex-col gap-(--ah-space-8) px-(--ah-space-9) py-(--ah-space-9)">
      <nav aria-label="Setup steps">
        <ol class="flex flex-wrap items-center gap-(--ah-space-4)">
          <li
            v-for="candidate in SETUP_STEPS"
            :key="candidate"
            class="text-small"
            :class="candidate === step ? 'text-text' : 'text-text-subtle'"
            :aria-current="candidate === step ? 'step' : undefined"
            :data-testid="`setup-step-marker-${candidate}`"
          >
            {{ candidate }}. {{ SETUP_STEP_TITLES[candidate] }}
          </li>
        </ol>
      </nav>

      <p
        v-if="error !== undefined"
        class="border border-border bg-surface p-(--ah-space-5) text-small text-status-broken"
        role="alert"
        data-testid="setup-error"
      >
        {{ error }}
      </p>

      <section
        v-if="step === 1"
        class="flex flex-col gap-(--ah-space-5)"
        aria-labelledby="setup-disclosure-heading"
        data-testid="setup-step-disclosure"
      >
        <div class="flex flex-col gap-(--ah-space-3)">
          <h2 id="setup-disclosure-heading" class="text-title-2 text-text">Every folder it reads</h2>
          <p class="text-body text-text-muted">
            Agent Hub reads the user-level folders below. Its first pass has already read them so the Dashboard has
            counts; this step names exactly what that pass touched. Nothing outside your home folder is read, no agent
            is launched, and no agent's file is written during Setup.
          </p>
        </div>

        <div class="flex flex-col gap-(--ah-space-4)" data-testid="setup-agent-list">
          <article
            v-for="agent in store.agents.agents"
            :key="agent.agentId"
            class="overflow-hidden rounded-lg border border-border bg-surface"
            data-testid="setup-agent"
            :data-agent-id="agent.agentId"
          >
            <div class="flex items-baseline gap-(--ah-space-4) px-(--ah-space-6) pt-(--ah-space-5) pb-(--ah-space-4)">
              <h3 class="text-title-3 text-text" data-testid="setup-agent-name">{{ agent.name }}</h3>
              <span class="text-small text-text-subtle" data-testid="setup-agent-availability">
                {{ AGENT_AVAILABILITY_LABELS[agentAvailabilityOf(agent)] }}
              </span>
            </div>

            <div class="px-(--ah-space-6) pb-(--ah-space-5)">
              <section
                v-for="group in agent.groups"
                :key="group.kind"
                class="border-t border-border pt-(--ah-space-4) first:border-t-0 first:pt-0"
              >
                <p class="mb-(--ah-space-2) text-caption uppercase tracking-overline text-text-muted">
                  {{ group.plural }}
                </p>
                <ul>
                  <li
                    v-for="path in group.paths"
                    :key="path.sourceId"
                    class="flex min-h-(--ah-size-row-list) items-center gap-(--ah-space-4)"
                    data-testid="setup-agent-path"
                  >
                    <code class="min-w-0 flex-1 break-all font-mono text-mono text-text-subtle">{{ path.path }}</code>
                    <span class="text-caption" :class="path.role === 'compat' ? 'text-text-subtle' : 'text-text-muted'">
                      {{ path.role }}
                    </span>
                    <span
                      v-if="path.isUnreadable"
                      class="text-caption text-status-broken"
                      data-testid="setup-path-unreadable"
                    >
                      Not readable
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      :aria-label="`Reveal ${path.path} in Finder`"
                      data-testid="setup-path-reveal"
                      @click="reveal(agent.agentId, path.sourceId)"
                    >
                      Reveal
                    </Button>
                  </li>
                </ul>
              </section>
            </div>
          </article>
        </div>

        <p class="text-small text-text-muted" data-testid="setup-log-disclosure">
          Agent Hub keeps one local log at
          <code class="font-mono text-mono text-text-subtle">~/Library/Logs/Agent Hub</code>, and nothing leaves this
          Mac: no telemetry, no update check, no remote asset. An unreadable folder is reported on the Agents screen
          with Reveal in Finder rather than asked about with a system permission dialog.
        </p>
      </section>

      <section
        v-else-if="step === 2"
        class="flex flex-col gap-(--ah-space-5)"
        aria-labelledby="setup-agents-heading"
        data-testid="setup-step-agents"
      >
        <div class="flex flex-col gap-(--ah-space-3)">
          <h2 id="setup-agents-heading" class="text-title-2 text-text">Choose which agents are scanned</h2>
          <p class="text-body text-text-muted">
            Every available agent starts selected. An agent you deselect contributes nothing to any count and is never
            read; this is a filter, not a migration, and it can be changed later in Settings → Agents.
          </p>
        </div>

        <fieldset class="flex flex-col gap-(--ah-space-3)">
          <legend class="mb-(--ah-space-2) text-caption uppercase tracking-overline text-text-muted">
            Agents to scan
          </legend>
          <label
            v-for="agent in store.agents.agents"
            :key="agent.agentId"
            class="flex items-start gap-(--ah-space-4) rounded-lg border border-border bg-surface p-(--ah-space-5)"
            :class="agentAvailabilityOf(agent) === 'unavailable' ? 'opacity-60' : ''"
            data-testid="setup-agent-choice"
            :data-agent-id="agent.agentId"
          >
            <input
              type="checkbox"
              class="mt-(--ah-space-1) size-(--ah-space-4)"
              :checked="selection.includes(agent.agentId)"
              :disabled="agentAvailabilityOf(agent) === 'unavailable'"
              data-testid="setup-agent-toggle"
              @change="toggleAgent(agent.agentId, $event)"
            />
            <span class="flex min-w-0 flex-1 flex-col gap-(--ah-space-1)">
              <span class="flex items-baseline gap-(--ah-space-3)">
                <span class="text-base-medium text-text" data-testid="setup-agent-choice-name">{{ agent.name }}</span>
                <span
                  class="text-small text-text-subtle"
                  data-testid="setup-agent-choice-availability"
                  :data-availability="agentAvailabilityOf(agent)"
                >
                  {{ AGENT_AVAILABILITY_LABELS[agentAvailabilityOf(agent)] }}
                </span>
              </span>
              <code class="break-all font-mono text-mono text-text-subtle" data-testid="setup-agent-choice-path">
                {{ rootPathsOf(agent.agentId) }}
              </code>
            </span>
          </label>
        </fieldset>

        <p v-if="hasNoAvailableAgents" class="text-small text-text-muted" data-testid="setup-no-agents">
          None of the five agents were found on this Mac. You can still finish: the Dashboard explains the empty
          inventory, and launching an agent once followed by a rescan is enough to bring it in.
        </p>
      </section>

      <section
        v-else-if="step === 3"
        class="flex flex-col gap-(--ah-space-5)"
        aria-labelledby="setup-theme-heading"
        data-testid="setup-step-theme"
      >
        <div class="flex flex-col gap-(--ah-space-3)">
          <h2 id="setup-theme-heading" class="text-title-2 text-text">Theme</h2>
          <p class="text-body text-text-muted">
            The choice is remembered and applies immediately. System follows the appearance macOS reports.
          </p>
        </div>

        <fieldset class="flex flex-col gap-(--ah-space-3)">
          <legend class="mb-(--ah-space-2) text-caption uppercase tracking-overline text-text-muted">Appearance</legend>
          <label
            v-for="option in THEMES"
            :key="option"
            class="flex items-start gap-(--ah-space-4) rounded-lg border border-border bg-surface p-(--ah-space-5)"
            data-testid="setup-theme-option"
            :data-theme-value="option"
          >
            <input
              type="radio"
              name="setup-theme"
              class="mt-(--ah-space-1) size-(--ah-space-4)"
              :value="option"
              :checked="store.theme === option"
              @change="chooseTheme(option)"
            />
            <span class="flex flex-col gap-(--ah-space-1)">
              <span class="text-base-medium text-text">{{ THEME_COPY[option].label }}</span>
              <span class="text-small text-text-subtle">{{ THEME_COPY[option].description }}</span>
            </span>
          </label>
        </fieldset>
      </section>

      <section
        v-else
        class="flex flex-col gap-(--ah-space-5)"
        aria-labelledby="setup-scan-heading"
        data-testid="setup-step-scan"
      >
        <div class="flex flex-col gap-(--ah-space-3)">
          <h2 id="setup-scan-heading" class="text-title-2 text-text">Read the folders once</h2>
          <p class="text-body text-text-muted">
            This is a full scan of the selected agents' sources. It reads files and writes nothing. Finishing is
            available even while it runs, and skipping it is never a worse end state than waiting.
          </p>
        </div>

        <div class="flex flex-col gap-(--ah-space-4) rounded-lg border border-border bg-surface p-(--ah-space-6)">
          <template v-if="store.isScanning">
            <p class="text-base-medium text-text" data-testid="setup-scan-scanning">Scanning…</p>
            <progress
              class="h-(--ah-space-1) w-full accent-accent"
              :value="progressValue"
              :max="progressMax"
              data-testid="setup-scan-progressbar"
            >
              {{ progressLabel }}
            </progress>
            <p class="font-mono text-mono text-text-subtle" data-testid="setup-scan-progress">{{ progressLabel }}</p>
            <Button variant="secondary" size="sm" data-testid="setup-scan-cancel" @click="cancelScan">
              Cancel scan
            </Button>
          </template>

          <template v-else>
            <p class="text-base-medium text-text" data-testid="setup-scan-state">
              {{ isCancelled ? 'Scan cancelled' : scanStateLabel }}
            </p>
            <p class="text-small text-text-muted" data-testid="setup-scan-note">
              {{
                isCancelled
                  ? 'The last completed scan is what the Dashboard will show. Nothing on disk changed.'
                  : 'Counts are from the last completed scan and are safe to finish with.'
              }}
            </p>
            <dl class="flex flex-wrap gap-(--ah-space-6)" aria-label="Last scan counts">
              <div v-for="kind in RESOURCE_KINDS" :key="kind" class="flex flex-col gap-(--ah-space-1)">
                <dt class="text-caption uppercase tracking-overline text-text-muted">
                  {{ RESOURCE_KIND_PLURALS[kind] }}
                </dt>
                <dd class="font-mono text-title-2 tabular-nums text-text" :data-testid="`setup-scan-count-${kind}`">
                  {{ store.counts[kind] }}
                </dd>
              </div>
            </dl>
            <Button variant="secondary" size="sm" data-testid="setup-scan-start" @click="scanAgain">Scan again</Button>
          </template>

          <p
            v-if="scanError !== undefined"
            class="text-small text-status-broken"
            role="alert"
            data-testid="setup-scan-error"
          >
            {{ scanError }}
          </p>
        </div>
      </section>

      <div class="flex items-center gap-(--ah-space-4) border-t border-border pt-(--ah-space-6)">
        <Button v-if="step > 1" variant="ghost" data-testid="setup-back" @click="goBack">Back</Button>
        <span class="flex-1" />
        <Button v-if="step < SETUP_STEP_COUNT" data-testid="setup-next" @click="goNext">Continue</Button>
        <Button v-else :disabled="isFinishing" data-testid="setup-finish" @click="finish">
          {{ isFinishing ? 'Finishing…' : 'Finish setup' }}
        </Button>
      </div>
    </div>
  </main>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { RESOURCE_KINDS } from '../../../shared/scan'
import type { AgentId } from '../../../shared/agents'
import { THEMES, type Theme } from '../../../shared/ipc/state'
import { completeSetup, revealInFinder, startScan, writeSettings } from '../bridge/client'
import Button from '../components/ui/Button/Button.vue'
import { agentAvailabilityOf, agentDisplayName, AGENT_AVAILABILITY_LABELS } from '../derive/agents'
import { RESOURCE_KIND_PLURALS } from '../derive/resource-kinds'
import {
  FIRST_SETUP_STEP,
  LAST_SETUP_STEP,
  parseSetupStep,
  SETUP_STEP_COUNT,
  SETUP_STEP_TITLES,
  SETUP_STEPS,
  type SetupStep,
} from '../derive/setup'
import { useAppStateStore } from '../stores/app-state'

/**
 * Setup is disclosure first: every folder, then the selection, then the theme,
 * then one scan. Skip ends it from any step and hands the same scanned state to
 * the Dashboard as Finish does; nothing here resets the index, deletes a backup
 * or writes an agent directory (`scope.md`, Setup).
 */
const store = useAppStateStore()
const route = useRoute()
const router = useRouter()

const heading = ref<HTMLElement | null>(null)
const step = computed<SetupStep>(() => parseSetupStep(route.params.step) ?? FIRST_SETUP_STEP)

const error = ref<string | undefined>()
const isFinishing = ref(false)

const selection = ref<AgentId[]>([])
watch(
  () => store.state?.settings.agentSelection,
  (value) => {
    selection.value = [...(value ?? [])]
  },
  { immediate: true },
)

const rootPathsOf = (agentId: AgentId): string => {
  const descriptor = store.state?.adapters.find((candidate) => candidate.agentId === agentId)
  return descriptor === undefined ? 'No path is declared' : descriptor.rootPath.join(' · ')
}

const hasNoAvailableAgents = computed(
  () => store.agents.agents.length > 0 && store.agents.agents.every((agent) => agent.isAvailable === false),
)

const THEME_COPY: Readonly<Record<Theme, { readonly label: string; readonly description: string }>> = {
  light: { label: 'Light', description: 'A bright interface for a bright room.' },
  dark: { label: 'Dark', description: 'A dim interface for a dim room.' },
  system: { label: 'System', description: 'Follow macOS and switch with it.' },
}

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
const progressValue = computed(() => progress.value?.index ?? 0)
const progressMax = computed(() => progress.value?.total ?? 1)
const progressLabel = computed(() => {
  const current = progress.value
  if (current === null) return ''
  return `${agentDisplayName(store.state?.adapters ?? [], current.agentId)} · ${current.sourceId} · source ${current.index} of ${current.total}`
})

const hasStartedScan = ref(false)
const isCancelled = ref(false)
const scanError = ref<string | undefined>()

const scanStateLabel = computed(() =>
  store.state?.scan === null || store.state?.scan === undefined ? 'No scan has finished yet' : 'Scan complete',
)

/**
 * The launch pass finished before this window existed, so it cannot show its
 * progress. Setup's fourth step is nevertheless a read a person can watch and
 * stop: `scan:start` is the one channel that streams progress and accepts a
 * cancel, and it refuses to overlap a pass already running.
 */
const ensureScanStarted = async (): Promise<void> => {
  if (hasStartedScan.value || store.isScanning) return

  hasStartedScan.value = true
  isCancelled.value = false
  scanError.value = undefined

  const reply = await startScan()
  // A selection change made after a re-run can already hold a pass; that is the
  // pass the step should show, not an error.
  if (!reply.ok && reply.error.code !== 'conflict') scanError.value = 'The scan could not be started. Try again.'
}

const cancelScan = async (): Promise<void> => {
  const reply = await store.cancelScan()
  if (reply.ok) isCancelled.value = true
}

const scanAgain = async (): Promise<void> => {
  hasStartedScan.value = false
  await ensureScanStarted()
}

const goNext = (): void => {
  const next = SETUP_STEPS.find((candidate) => candidate === step.value + 1)
  if (next !== undefined) void router.push({ name: 'setup', params: { step: String(next) } })
}

const goBack = (): void => {
  const previous = SETUP_STEPS.find((candidate) => candidate === step.value - 1)
  if (previous !== undefined) void router.push({ name: 'setup', params: { step: String(previous) } })
}

/**
 * Completion is the one durable fact Setup records. It never deletes the index
 * or a backup, so re-running it from About is safe.
 */
const finish = async (): Promise<void> => {
  if (isFinishing.value) return

  error.value = undefined
  isFinishing.value = true
  const reply = await completeSetup()
  isFinishing.value = false

  if (!reply.ok) {
    error.value = 'Setup could not be recorded. Try again.'
    return
  }

  await router.replace({ name: 'dashboard' })
}

watch(step, (next) => {
  if (next === LAST_SETUP_STEP) void ensureScanStarted()
  void nextTick(() => heading.value?.focus())
})

onMounted(() => {
  if (parseSetupStep(route.params.step) === null) {
    void router.replace({ name: 'setup', params: { step: String(FIRST_SETUP_STEP) } })
  }

  heading.value?.focus()
  if (step.value === LAST_SETUP_STEP) void ensureScanStarted()
})
</script>
