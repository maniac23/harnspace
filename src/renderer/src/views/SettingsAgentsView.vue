<template>
  <main class="flex min-h-0 flex-1 flex-col bg-canvas" data-testid="settings-agents">
    <div class="flex w-full flex-col gap-6 px-8 pt-8 pb-12">
      <SettingsNav />
      <PageHeader title="Agents" :show-restore="false">
        <template #description>
          Every available agent starts selected. A deselected agent is never read and contributes nothing to any count;
          this is a filter, not a migration. Re-enabling one reads it again on the next scan, without a restart.
        </template>
      </PageHeader>

      <Notice v-if="store.hasNoSelectedAgents" data-testid="settings-no-agents">
        <span class="font-medium">No agents are selected.</span> Harnspace reads only the agents you select. With none
        selected nothing is read. Select at least one agent below to start reading it.
      </Notice>

      <Card body="list">
        <div class="divide-y divide-border">
          <FormRow
            v-for="agent in store.agents.agents"
            :key="agent.agentId"
            :label="agent.name"
            :class="isUnavailable(agent) ? 'opacity-60' : ''"
            data-testid="settings-agent-row"
            :data-agent-id="agent.agentId"
            :data-availability="agentAvailabilityOf(agent)"
          >
            <template #leading>
              <AgentMark :agent="agent.agentId" :size="16" />
            </template>

            <template #hint>
              <span class="flex flex-wrap items-baseline gap-x-2">
                <span data-testid="settings-agent-availability" :data-availability="agentAvailabilityOf(agent)">
                  {{ AGENT_AVAILABILITY_LABELS[agentAvailabilityOf(agent)] }}
                </span>
                <span aria-hidden="true">·</span>
                <span>Skills {{ skillCapabilityLabelOf(agent.agentId) }}</span>
              </span>
              <code
                class="mt-1 block break-all font-mono text-caption text-ink-subtle"
                data-testid="settings-agent-path"
              >
                {{ rootPathsOf(agent.agentId) }}
              </code>
            </template>

            <input
              type="checkbox"
              class="size-4 accent-accent"
              :checked="isSelected(agent.agentId)"
              :disabled="isUnavailable(agent) && !isSelected(agent.agentId)"
              :aria-label="`Scan ${agent.name}`"
              data-testid="settings-agent-toggle"
              :data-agent-id="agent.agentId"
              @change="toggleAgent(agent.agentId, $event)"
            />
          </FormRow>
        </div>
      </Card>

      <p v-if="store.isScanning" role="status" class="text-small text-ink-muted" data-testid="settings-agents-scanning">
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
      <p v-if="noAgentsFound" class="text-small text-ink-muted" data-testid="settings-agents-none-found">
        None of the five agents were found on this Mac. The Dashboard explains the empty inventory; launching an agent
        once followed by a rescan is enough to bring it in.
      </p>

      <Notice v-if="readOnlyAgents.length > 0" tone="neutral" data-testid="settings-read-only">
        <span class="font-medium">Read-only agents.</span> {{ joinNames(readOnlyAgents) }}
        {{ readOnlyAgents.length === 1 ? 'is' : 'are' }} read-only for skills — Harnspace has no writer for their
        skills, so it lists them and never changes them. Every agent’s plugins and MCP servers are read-only too.
      </Notice>
    </div>
  </main>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'

import type { SkillCapability } from '../../../shared/adapters/types'
import type { AgentId } from '../../../shared/agents'
import { writeSettings } from '../bridge/client'
import AgentMark from '../components/AgentMark/AgentMark.vue'
import SettingsNav from '../components/SettingsNav/SettingsNav.vue'
import Card from '../components/ui/Card/Card.vue'
import FormRow from '../components/ui/FormRow/FormRow.vue'
import Notice from '../components/ui/Notice/Notice.vue'
import PageHeader from '../components/ui/PageHeader/PageHeader.vue'
import {
  agentAvailabilityOf,
  AGENT_AVAILABILITY_LABELS,
  agentDescriptorOf,
  agentDescriptorsInOrder,
  agentProseName,
  type AgentRow,
  hasNoAvailableAgents,
} from '../derive/agents'
import { joinNames } from '../derive/names'
import { useAppStateStore } from '../stores/app-state'

/**
 * Settings → Agents is the selection as a filter (`scope.md`, Selection). The
 * write is followed by a scan scoped to the new set, so a deselected agent's
 * rows and counts disappear without a restart. The checkbox is the pushed
 * state, not a local copy (`ipc.md`: nothing is applied optimistically), so a
 * successful push is what moves it and a failed write leaves it as it was.
 */
const store = useAppStateStore()

const SKILL_CAPABILITY_LABELS: Readonly<Record<SkillCapability, string>> = {
  none: 'Not read',
  read: 'Read only',
  'read+write': 'Read and write',
}

const selectionError = ref<string | undefined>()

const isSelected = (agentId: AgentId): boolean => (store.state?.settings.agentSelection ?? []).includes(agentId)

const isUnavailable = (agent: AgentRow): boolean => agentAvailabilityOf(agent) === 'unavailable'

const skillCapabilityLabelOf = (agentId: AgentId): string => {
  const capability = agentDescriptorOf(store.state?.adapters ?? [], agentId)?.capabilities.skill
  return capability === undefined ? 'Unknown' : SKILL_CAPABILITY_LABELS[capability]
}

const rootPathsOf = (agentId: AgentId): string => {
  const descriptor = agentDescriptorOf(store.state?.adapters ?? [], agentId)
  return descriptor === undefined ? 'No path is declared' : descriptor.rootPath.join(' · ')
}

/** A read-only skill source has no writer, so the notice names the agents it applies to. */
const readOnlyAgents = computed<readonly string[]>(() => {
  const adapters = store.state?.adapters ?? []
  return agentDescriptorsInOrder(adapters)
    .filter((adapter) => adapter.capabilities.skill === 'read')
    .map((adapter) => agentProseName(adapters, adapter.agentId))
})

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
