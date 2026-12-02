<template>
  <section
    class="flex flex-col gap-3 border-t border-border pt-7"
    aria-labelledby="settings-agents-heading"
    data-testid="settings-agents-section"
  >
    <div class="flex flex-col gap-1">
      <h2 id="settings-agents-heading" class="text-title-2 text-ink">Agents</h2>
      <p class="text-body text-ink-muted">
        Every available agent starts selected. A deselected agent is never read and contributes nothing to any count;
        this is a filter, not a migration. Re-enabling one reads it again on the next scan, without a restart.
      </p>
    </div>

    <!-- The fix is directly below: the warning qualifies the checkboxes without
         replacing them, because the selection is what the section is for. -->
    <Notice v-if="store.hasNoAgents" data-testid="settings-no-agents">
      <span class="font-medium text-ink">No agents are selected.</span>
      Harnspace reads only the agents you select. With none selected nothing is read. Tick an agent below to start
      reading it.
    </Notice>

    <Card>
      <div class="divide-y divide-border">
        <FormRow
          v-for="agent in store.agents"
          :key="agent.id"
          :label="agent.name"
          :class="isUnavailable(agent.id) ? 'opacity-60' : ''"
          data-testid="settings-agent-row"
          :data-agent-id="agent.id"
          :data-availability="store.availabilityOf(agent.id)"
        >
          <template #hint>
            <span class="flex flex-wrap items-baseline gap-x-2">
              <span>{{ AGENT_AVAILABILITY_LABELS[store.availabilityOf(agent.id)] }}</span>
              <span aria-hidden="true">·</span>
              <span>Skills {{ CAPABILITY_LABEL[agent.capabilities.skill] }}</span>
              <StatusLabel v-if="store.isDegraded(agent.id)" tone="drifted" icon="info">
                One source unreadable
              </StatusLabel>
            </span>
            <span class="mt-1 block font-mono text-caption text-ink-subtle">{{ agent.roots.join(' · ') }}</span>
          </template>

          <input
            type="checkbox"
            class="size-4 accent-accent"
            :checked="store.isSelected(agent.id)"
            :disabled="isToggleDisabled(agent.id)"
            :aria-label="`Scan ${agent.name}`"
            data-testid="settings-agent-toggle"
            :data-agent-id="agent.id"
            @change="toggleAgent(agent.id, $event)"
          />
        </FormRow>
      </div>
    </Card>

    <p v-if="store.facts.scanning !== undefined" class="text-small text-ink-muted">
      Reading the new selection now. Counts and statuses update when the scan finishes.
    </p>

    <Notice tone="neutral" data-testid="settings-read-only">
      <span class="font-medium text-ink">Read-only agents.</span>
      Cursor and Copilot are read-only for skills — Harnspace has no writer for their skills, so it lists them and
      never changes them. Every agent’s plugins and MCP servers are read-only too.
    </Notice>
  </section>
</template>

<script setup lang="ts">
import type { AgentId } from '../../../../src/shared/agents'
import { AGENT_AVAILABILITY_LABELS } from '@/derive/agents'
import Card from '@/components/ui/Card/Card.vue'
import FormRow from '@/components/ui/FormRow/FormRow.vue'
import Notice from '@/components/ui/Notice/Notice.vue'
import StatusLabel from '@/components/ui/StatusLabel/StatusLabel.vue'

import { CAPABILITY_LABEL } from '../agents/fixtures'
import { useSettingsPrototypeStore } from './store'

/**
 * The selection as a filter, drawn as form rows. An unavailable agent can be
 * deselected but not re-enabled; an agent the scan has not observed stays
 * selectable, because unknown is not unavailable.
 */
const store = useSettingsPrototypeStore()

const isUnavailable = (agentId: AgentId): boolean => store.availabilityOf(agentId) === 'unavailable'

const isToggleDisabled = (agentId: AgentId): boolean => isUnavailable(agentId) && !store.isSelected(agentId)

const toggleAgent = (agentId: AgentId, event: Event): void => {
  const target = event.target
  if (target instanceof HTMLInputElement) store.toggleAgent(agentId, target.checked)
}
</script>
