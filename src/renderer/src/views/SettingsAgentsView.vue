<template>
  <main class="flex min-h-screen flex-col bg-canvas" data-testid="settings-agents">
    <header
      class="flex h-(--ah-size-toolbar) shrink-0 items-center gap-(--ah-space-5) border-b border-border px-(--ah-space-6)"
    >
      <h1 class="text-title-3 text-text">Agents</h1>
      <span class="flex-1" />
      <SettingsNav />
    </header>

    <div class="mx-auto flex w-full max-w-3xl flex-col gap-(--ah-space-6) px-(--ah-space-9) py-(--ah-space-9)">
      <p class="max-w-3xl text-body text-text-muted">
        Every available agent starts selected. A deselected agent is never read and contributes nothing to any count;
        this is a filter, not a migration. Re-enabling one reads it again on the next scan, without a restart.
      </p>

      <fieldset class="flex flex-col gap-(--ah-space-3)">
        <legend class="mb-(--ah-space-2) text-caption uppercase tracking-overline text-text-muted">
          Agents to scan
        </legend>
        <label
          v-for="agent in store.agents.agents"
          :key="agent.agentId"
          class="flex items-start gap-(--ah-space-4) rounded-lg border border-border bg-surface p-(--ah-space-5)"
          :class="isUnavailable(agent) ? 'opacity-60' : ''"
          data-testid="settings-agent-choice"
          :data-agent-id="agent.agentId"
        >
          <input
            type="checkbox"
            class="mt-(--ah-space-1) size-(--ah-space-4)"
            :checked="isSelected(agent.agentId)"
            :disabled="isUnavailable(agent) && !isSelected(agent.agentId)"
            data-testid="settings-agent-toggle"
            @change="toggleAgent(agent.agentId, $event)"
          />
          <span class="flex min-w-0 flex-1 flex-col gap-(--ah-space-1)">
            <span class="flex items-baseline gap-(--ah-space-3)">
              <span class="text-base-medium text-text" data-testid="settings-agent-name">{{ agent.name }}</span>
              <span
                class="text-small text-text-subtle"
                data-testid="settings-agent-availability"
                :data-availability="agentAvailabilityOf(agent)"
              >
                {{ AGENT_AVAILABILITY_LABELS[agentAvailabilityOf(agent)] }}
              </span>
            </span>
            <code class="break-all font-mono text-mono text-text-subtle" data-testid="settings-agent-path">
              {{ rootPathsOf(agent.agentId) }}
            </code>
          </span>
        </label>
      </fieldset>

      <p v-if="store.isScanning" class="text-small text-text-muted" data-testid="settings-agents-scanning">
        Reading the new selection now. Counts and statuses update when the scan finishes.
      </p>
      <p
        v-if="selectionError !== undefined"
        class="text-small text-status-broken"
        role="alert"
        data-testid="settings-agents-error"
      >
        {{ selectionError }}
      </p>
      <p v-if="noAgentsFound" class="text-small text-text-muted" data-testid="settings-no-agents">
        None of the five agents were found on this Mac. The Dashboard explains the empty inventory; launching an agent
        once followed by a rescan is enough to bring it in.
      </p>
    </div>
  </main>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'

import type { AgentId } from '../../../shared/agents'
import { writeSettings } from '../bridge/client'
import SettingsNav from '../components/SettingsNav/SettingsNav.vue'
import { type AgentRow, agentAvailabilityOf, AGENT_AVAILABILITY_LABELS, hasNoAvailableAgents } from '../derive/agents'
import { useAppStateStore } from '../stores/app-state'

/**
 * Settings → Agents is the selection as a filter (`scope.md`, Selection). The
 * write is followed by a scan scoped to the new set, so a deselected agent's
 * rows and counts disappear without a restart. The checkbox is the pushed
 * state, not a local copy (`ipc.md`: nothing is applied optimistically), so a
 * successful push is what moves it and a failed write leaves it as it was.
 */
const store = useAppStateStore()

const selectionError = ref<string | undefined>()

const isSelected = (agentId: AgentId): boolean => (store.state?.settings.agentSelection ?? []).includes(agentId)

const isUnavailable = (agent: AgentRow): boolean => agentAvailabilityOf(agent) === 'unavailable'

const rootPathsOf = (agentId: AgentId): string => {
  const descriptor = store.state?.adapters.find((candidate) => candidate.agentId === agentId)
  return descriptor === undefined ? 'No path is declared' : descriptor.rootPath.join(' · ')
}

const noAgentsFound = computed(() => hasNoAvailableAgents(store.agents))

/**
 * An unavailable agent that is selected stays checkable so it can be
 * deselected; once out, it cannot be re-enabled without being found. Nothing
 * is written until main accepts the patch.
 */
const toggleAgent = async (agentId: AgentId, event: Event): Promise<void> => {
  const isChecked = (event.target as HTMLInputElement).checked
  const current = store.state?.settings.agentSelection ?? []
  const next = isChecked
    ? [...current.filter((candidate) => candidate !== agentId), agentId]
    : current.filter((candidate) => candidate !== agentId)

  selectionError.value = undefined
  const reply = await writeSettings({ agentSelection: next })
  if (!reply.ok) selectionError.value = 'That selection could not be saved. Try again.'
}
</script>
