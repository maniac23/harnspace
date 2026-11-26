<template>
  <section class="flex flex-col gap-4" aria-label="Agents to scan" data-testid="setup-step-agents">
    <p class="text-body text-ink-muted">
      Every available agent starts selected. A deselected agent contributes nothing to any count and is never read;
      this is a filter, not a migration, and it can be changed later in Settings → Agents.
    </p>

    <fieldset class="flex flex-col gap-3">
      <legend class="sr-only">Agents to scan</legend>
      <label
        v-for="agent in AGENTS"
        :key="agent.id"
        class="flex items-start gap-4 rounded-card border border-border bg-surface p-5"
        :class="store.availabilityOf(agent.id) === 'unavailable' ? 'opacity-60' : ''"
        data-testid="setup-agent-choice"
        :data-agent-id="agent.id"
        :data-availability="store.availabilityOf(agent.id)"
      >
        <input
          type="checkbox"
          class="mt-0.5 size-4 accent-accent"
          :checked="store.selection.includes(agent.id)"
          :disabled="store.availabilityOf(agent.id) === 'unavailable'"
          data-testid="setup-agent-toggle"
          @change="toggle(agent.id, $event)"
        />
        <span class="flex min-w-0 flex-1 flex-col gap-1">
          <span class="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span class="text-base-medium text-ink" data-testid="setup-agent-choice-name">{{ agent.name }}</span>
            <Pill
              :variant="store.availabilityOf(agent.id) === 'available' ? 'ok' : 'neutral'"
              :dot="store.availabilityOf(agent.id) === 'available'"
              data-testid="setup-agent-choice-availability"
              :data-availability="store.availabilityOf(agent.id)"
            >
              {{ AGENT_AVAILABILITY_LABELS[store.availabilityOf(agent.id)] }}
            </Pill>
          </span>
          <code class="break-all font-mono text-mono text-ink-subtle" data-testid="setup-agent-choice-path">
            {{ agent.roots.join(' · ') }}
          </code>
          <span v-if="store.availabilityOf(agent.id) === 'unavailable'" class="text-caption text-ink-subtle">
            No folder at {{ agent.roots.join(' or ') }}; there is nothing to read.
          </span>
        </span>
      </label>
    </fieldset>

    <Notice v-if="store.availableAgents.length === 0" tone="neutral" data-testid="setup-zero-agents">
      None of the five agents were found on this Mac. You can still finish: the Dashboard explains the empty
      inventory, and launching an agent once followed by a rescan is enough to bring it in.
    </Notice>
  </section>
</template>

<script setup lang="ts">
import type { AgentId } from '../../../../src/shared/agents'
import Notice from '@/components/ui/Notice/Notice.vue'
import Pill from '@/components/ui/Pill/Pill.vue'
import { AGENT_AVAILABILITY_LABELS } from '@/derive/agents'

import { AGENTS } from './fixtures'
import { useSetupPrototypeStore } from './store'

/**
 * Selection is a checkbox and a resolved path, never a disabled control with no
 * explanation. An unavailable agent is unchecked and says where Agent Hub
 * looked; a selected one is read, and clearing them all blocks Continue in the
 * footer with the reason beside the button.
 */
const store = useSetupPrototypeStore()

const toggle = (agentId: AgentId, event: Event): void => {
  const target = event.target
  if (!(target instanceof HTMLInputElement)) return
  store.toggleAgent(agentId, target.checked)
}
</script>
