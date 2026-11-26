<template>
  <Card>
    <div class="flex flex-col gap-4" :data-agent-id="agent.id" :data-availability="display">
      <header class="flex items-start gap-3">
        <IconTile size="md" tone="raised">
          <AgentGlyph :agent="agent.id" :size="16" />
        </IconTile>
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h2 class="text-title-3 text-ink">{{ agent.name }}</h2>
            <Pill
              :variant="display === 'available' ? 'ok' : 'neutral'"
              :dot="display === 'available'"
              size="md"
              :title="availabilityTitle"
              data-testid="agent-availability"
              :data-availability="display"
            >
              <CircleHelp v-if="display === 'unknown'" :size="14" :stroke-width="1.5" aria-hidden="true" />
              {{ AGENT_AVAILABILITY_LABELS[display] }}
            </Pill>
          </div>
        </div>
      </header>

      <div class="flex flex-col gap-3">
        <section
          v-for="kind in agent.kinds"
          :key="kind.kind"
          class="border-t border-border pt-3 first:border-t-0 first:pt-0"
          :data-kind="kind.kind"
        >
          <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h3 class="text-caption uppercase tracking-overline text-ink-subtle">
              {{ RESOURCE_KIND_PLURALS[kind.kind] }}
            </h3>
            <span class="text-small tabular-nums text-ink-subtle" :data-count="kind.kind">
              <template v-if="countsOf[kind.kind] === null">—</template>
              <template v-else>
                {{ countsOf[kind.kind] }}
                {{ countsOf[kind.kind] === 1 ? 'installation' : 'installations' }}
              </template>
            </span>
            <StatusLabel v-if="degradationOf(kind.kind) !== undefined" :tone="degradationTone(kind.kind)" icon="warning">
              {{ degradationOf(kind.kind)?.state === 'unreadable' ? 'Unreadable' : 'Partial' }}
            </StatusLabel>
            <StatusLabel v-if="brokenOf(kind.kind) !== undefined" tone="broken" icon="warning">
              {{ brokenOf(kind.kind)?.count }} Broken
            </StatusLabel>
            <span class="ml-auto text-caption text-ink-subtle">
              Agent Hub may:
              <span class="text-ink">{{ CAPABILITY_LABEL[agent.capabilities[kind.kind]] }}</span>
            </span>
          </div>

          <!-- Read-only is a capability, not a disability: the reason sits at
               full strength here and the paths and Reveal below stay ordinary. -->
          <p v-if="readOnlyOf(kind.kind) !== null" class="mt-1 text-caption text-ink-subtle">
            {{ readOnlyOf(kind.kind) }}
          </p>

          <div
            v-if="degradationOf(kind.kind) !== undefined"
            class="mt-2 flex items-center gap-2 border-l px-3 py-2 text-small text-ink-muted"
            :class="
              degradationOf(kind.kind)?.state === 'unreadable'
                ? 'border-status-broken bg-surface-raised'
                : 'border-status-drifted bg-surface-raised'
            "
            data-testid="agent-kind-degraded"
          >
            <TriangleAlert
              :size="14"
              :stroke-width="1.5"
              class="shrink-0"
              :class="degradationOf(kind.kind)?.state === 'unreadable' ? 'text-status-broken' : 'text-status-drifted'"
              aria-hidden="true"
            />
            <span class="min-w-0 flex-1">{{ degradationCopy(kind.kind) }}</span>
            <Button variant="secondary" size="sm" class="shrink-0" :title="REVEAL_TITLE">Reveal in Finder</Button>
          </div>

          <p v-if="brokenOf(kind.kind) !== undefined" class="mt-1 text-small text-ink-muted">
            {{ brokenOf(kind.kind)?.note }}
          </p>

          <ul class="mt-1.5">
            <li
              v-for="entry in kind.sources"
              :key="entry.id"
              class="flex min-h-7 items-center gap-3"
              data-testid="agent-source"
            >
              <code class="min-w-0 flex-1 break-all font-mono text-mono text-ink-muted" :title="entry.path">
                {{ entry.path }}
              </code>
              <span class="text-caption text-ink-subtle">{{ entry.role }}</span>
              <span
                v-if="isUnreadableSource(kind.kind, entry.id)"
                class="text-caption text-status-broken"
                data-testid="agent-source-unreadable"
              >
                not read
              </span>
              <Button variant="ghost" size="sm" :title="REVEAL_TITLE">Reveal</Button>
            </li>
          </ul>
        </section>
      </div>
    </div>
  </Card>
</template>

<script setup lang="ts">
import { CircleHelp, TriangleAlert } from '@lucide/vue'
import { computed } from 'vue'

import type { ResourceKind } from '../../../../src/shared/scan'
import Button from '@/components/ui/Button/Button.vue'
import Card from '@/components/ui/Card/Card.vue'
import IconTile from '@/components/ui/IconTile/IconTile.vue'
import Pill from '@/components/ui/Pill/Pill.vue'
import StatusLabel from '@/components/ui/StatusLabel/StatusLabel.vue'
import { AGENT_AVAILABILITY_LABELS, type AgentDisplayState } from '@/derive/agents'
import { RESOURCE_KIND_PLURALS } from '@/derive/resource-kinds'

import AgentGlyph from '../shared/AgentGlyph.vue'
import { REVEAL_TITLE } from '../shared/no-ops'
import { CAPABILITY_LABEL, readOnlyReason, type AgentFixture } from './fixtures'
import { useAgentsPrototypeStore } from './store'

/**
 * One agent, whole: what it is, what Agent Hub may do with each kind, and every
 * source it reads. The card is the unit the screen repeats five times, so the
 * three availability labels sit side by side above it and a read-only kind says
 * why in its own row rather than by disabling anything.
 */
interface Props {
  agent: AgentFixture
}

const props = defineProps<Props>()

const store = useAgentsPrototypeStore()

const display = computed<AgentDisplayState>(() => store.displayOf(props.agent.id))
const countsOf = computed(() => store.countsOf(props.agent.id))

const availabilityTitle = computed(() => {
  switch (display.value) {
    case 'available':
      return 'The last scan found this agent’s own folder.'
    case 'unavailable':
      return 'The last scan looked for this agent and found no folder.'
    case 'unknown':
      return 'No completed scan has observed this agent; unknown is not unavailable.'
    case 'not-selected':
      return 'This agent is not selected, so it is not being read. Its counts are from the last scan.'
  }
})

const readOnlyOf = (kind: ResourceKind): string | null => readOnlyReason(props.agent, kind)

const degradationOf = (kind: ResourceKind) => store.degradationOf(props.agent.id, kind)

const degradationTone = (kind: ResourceKind): 'broken' | 'drifted' =>
  degradationOf(kind)?.state === 'unreadable' ? 'broken' : 'drifted'

const brokenOf = (kind: ResourceKind) => store.brokenOf(props.agent.id, kind)

const isUnreadableSource = (kind: ResourceKind, sourceId: string): boolean => {
  const degradation = degradationOf(kind)
  return degradation?.state === 'unreadable' && degradation.sourceId === sourceId
}

const degradationCopy = (kind: ResourceKind): string => {
  const degradation = degradationOf(kind)
  if (degradation === undefined) return ''

  const path = degradation.path
  const count = countsOf.value[kind]

  if (degradation.state === 'unreadable') {
    return `Could not read ${path}. This kind is unknown, not empty: ${count ?? '—'} is what the scan could read.`
  }
  return `Only part of ${path} could be read, so this count may be missing resources.`
}
</script>
