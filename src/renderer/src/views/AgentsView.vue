<template>
  <main class="flex min-h-screen flex-col bg-canvas" data-testid="agents">
    <header
      class="flex h-(--ah-size-toolbar) shrink-0 items-center gap-(--ah-space-5) border-b border-border px-(--ah-space-6)"
    >
      <h1 class="text-title-3 text-text">Agents</h1>
      <span class="flex-1" />
      <p class="text-small text-text-subtle" data-testid="agents-freshness">{{ freshness }}</p>
      <RouterLink
        to="/dashboard"
        class="text-base-medium text-accent-strong hover:underline"
        data-testid="agents-dashboard-link"
      >
        Dashboard
      </RouterLink>
    </header>

    <div class="mx-auto flex w-full max-w-5xl flex-col gap-(--ah-space-6) px-(--ah-space-9) py-(--ah-space-9)">
      <p class="max-w-3xl text-body text-text-muted">
        Agent Hub reads the user-level folders below. Availability means the agent's own directory exists; a
        compatibility path is read only when the agent that owns it is available. Nothing outside this Mac is read.
      </p>

      <section
        v-if="zeroState !== undefined"
        class="flex flex-col gap-(--ah-space-4) rounded-lg border border-border bg-surface p-(--ah-space-7)"
        data-testid="agents-zero"
        :data-zero-kind="store.agents.summary.kind"
      >
        <h2 class="text-title-3 text-text">{{ zeroState.title }}</h2>
        <p class="max-w-3xl text-body text-text-muted">{{ zeroState.message }}</p>
      </section>

      <div class="flex flex-col gap-(--ah-space-5)" data-testid="agents-list">
        <article
          v-for="agent in store.agents.agents"
          :key="agent.agentId"
          class="overflow-hidden rounded-lg border border-border bg-surface"
          :class="agent.unreadableGroups.length > 0 ? 'border-l-status-broken' : ''"
          data-testid="agent-row"
          :data-agent-id="agent.agentId"
        >
          <div class="flex items-baseline gap-(--ah-space-4) px-(--ah-space-6) pt-(--ah-space-5) pb-(--ah-space-4)">
            <h2 class="text-title-3 text-text" data-testid="agent-name">{{ agent.name }}</h2>
            <span
              class="inline-flex items-center rounded-pill border border-border px-(--ah-space-3) py-(--ah-space-1) text-caption"
              :class="AVAILABILITY_TONE[displayStateOf(agent)]"
              data-testid="agent-availability"
              :data-availability="displayStateOf(agent)"
            >
              {{ AVAILABILITY_LABELS[displayStateOf(agent)] }}
            </span>
            <span class="ml-auto whitespace-nowrap text-small text-text-subtle">
              <span v-for="(kind, index) in RESOURCE_KINDS" :key="kind">
                <span v-if="index > 0"> · </span>
                {{ RESOURCE_KIND_PLURALS[kind] }}
                <b class="font-medium tabular-nums text-text" :data-testid="`agent-count-${kind}`">
                  {{ agent.counts[kind] }}
                </b>
              </span>
            </span>
          </div>

          <div
            v-for="group in agent.unreadableGroups"
            :key="`error-${group.kind}`"
            class="mx-(--ah-space-6) mb-(--ah-space-4) flex items-center gap-(--ah-space-3) border-l border-status-broken bg-surface-raised px-(--ah-space-4) py-(--ah-space-3) text-small text-text-muted"
            data-testid="agent-error"
          >
            <TriangleAlert class="size-(--ah-type-caption-size) shrink-0 text-status-broken" aria-hidden="true" />
            <span>
              Could not read this agent's {{ group.label.toLowerCase() }} source. That kind is unknown, not empty.
            </span>
            <span class="flex-1" />
            <Button
              v-if="group.unreadableSourceId !== undefined"
              variant="secondary"
              size="sm"
              data-testid="agent-error-reveal"
              @click="reveal(agent.agentId, group.unreadableSourceId)"
            >
              Reveal in Finder
            </Button>
          </div>

          <div class="px-(--ah-space-6) pb-(--ah-space-5)">
            <section
              v-for="group in agent.groups"
              :key="group.kind"
              class="border-t border-border pt-(--ah-space-4) first:border-t-0 first:pt-0"
              :data-testid="`agent-kind-${group.kind}`"
            >
              <div class="mb-(--ah-space-2) flex items-baseline gap-(--ah-space-3)">
                <span class="text-caption uppercase tracking-[0.06em] text-text-muted">{{ group.plural }}</span>
                <span class="text-small tabular-nums text-text-subtle">
                  {{ group.count }} {{ group.count === 1 ? 'installation' : 'installations' }}
                </span>
                <span v-if="group.state === 'unreadable'" class="text-caption text-status-broken">Unreadable</span>
                <span v-else-if="group.state === 'partial'" class="text-caption text-status-drifted">Partial</span>
              </div>

              <ul>
                <li
                  v-for="path in group.paths"
                  :key="path.sourceId"
                  class="flex min-h-(--ah-size-row-list) items-center gap-(--ah-space-4)"
                  data-testid="agent-path-row"
                >
                  <code class="min-w-0 flex-1 truncate font-mono text-mono text-text-subtle" data-testid="agent-path">
                    {{ path.path }}
                  </code>
                  <span class="text-caption" :class="path.role === 'compat' ? 'text-text-subtle' : 'text-text-muted'">
                    {{ path.role }}
                  </span>
                  <span v-if="isUnreadablePath(group, path)" class="text-caption text-status-broken">not read</span>
                  <Button
                    variant="ghost"
                    size="sm"
                    data-testid="agent-reveal"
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
    </div>
  </main>
</template>

<script setup lang="ts">
import { TriangleAlert } from '@lucide/vue'
import { computed } from 'vue'
import { RouterLink } from 'vue-router'

import type { AgentId } from '../../../shared/agents'
import { RESOURCE_KINDS } from '../../../shared/scan'
import { revealInFinder } from '../bridge/client'
import Button from '../components/ui/Button/Button.vue'
import { useScanFreshness } from '../composables/useScanFreshness'
import { type AgentKindGroup, type AgentRow, type AgentSourcePath } from '../derive/agents'
import { RESOURCE_KIND_PLURALS } from '../derive/resource-kinds'
import { useAppStateStore } from '../stores/app-state'

/**
 * One card per agent, in registry order: availability, per-kind counts, every
 * source path the descriptor declares, and Reveal on each path. An unreadable
 * kind degrades that kind alone (`adapters.md`, "Errors are scoped to (agent,
 * kind)"), which is why the error sits inside the card rather than above the
 * list.
 */
const store = useAppStateStore()
const freshness = useScanFreshness()

type AgentDisplayState = 'available' | 'unavailable' | 'not-selected' | 'unknown'

/**
 * Selection and scan coverage are not availability (`GLOSSARY.md`), so the
 * label is chosen here from both facts. The row's `isAvailable` stays a plain
 * boolean-or-unknown.
 */
const displayStateOf = (agent: AgentRow): AgentDisplayState => {
  if (!agent.isSelected) return 'not-selected'
  if (agent.isAvailable === null) return 'unknown'
  return agent.isAvailable ? 'available' : 'unavailable'
}

const AVAILABILITY_LABELS: Readonly<Record<AgentDisplayState, string>> = {
  available: 'Available',
  unavailable: 'Not available',
  'not-selected': 'Not selected',
  unknown: 'Not scanned yet',
}

// Availability is a fact, not an action: the accent belongs to buttons and
// links, so these differ by text tone only.
const AVAILABILITY_TONE: Readonly<Record<AgentDisplayState, string>> = {
  available: 'text-text',
  unavailable: 'text-text-subtle',
  'not-selected': 'text-text-subtle',
  unknown: 'text-text-subtle',
}

const zeroState = computed<{ title: string; message: string } | undefined>(() => {
  switch (store.agents.summary.kind) {
    case 'none-selected':
      return {
        title: 'No agents are selected',
        message:
          'Agent Hub reads only the agents you select. With none selected, every count is zero because nothing was looked at — not because nothing exists. Choose agents in Settings → Agents.',
      }
    case 'awaiting-scan':
      return {
        title: 'Waiting for the next scan',
        message:
          'Availability is only known for agents the last scan read. The newly selected agents have not been read yet; the next scan will cover them, and the paths below are where it will look.',
      }
    case 'none-available':
      return {
        title: 'None of the selected agents were found',
        message:
          'Agent Hub looked for Claude Code, Codex, OpenCode, Cursor and Copilot in VS Code at their usual user-level folders on this Mac. None of the selected agents exist yet. Launch one of them once, then rescan; the paths below are where it will look.',
      }
    case 'no-scan':
      return {
        title: 'No scan has finished yet',
        message:
          'The paths below come from the app itself, but availability and counts arrive with the first scan. Nothing has been read from them.',
      }
    case 'some':
      return undefined
  }
})

const isUnreadablePath = (group: AgentKindGroup, path: AgentSourcePath): boolean =>
  group.state === 'unreadable' && (path.isUnreadable || group.unreadableSourceId === path.sourceId)

const reveal = (agentId: AgentId, sourceId: string): void => {
  void revealInFinder({ kind: 'source', agentId, sourceId })
}
</script>
