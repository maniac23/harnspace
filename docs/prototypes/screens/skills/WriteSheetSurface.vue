<template>
  <div class="absolute inset-0 z-40" data-testid="write-sheet" :data-operation="scenario.operation" :data-phase="scenario.phase">
    <div class="absolute inset-0 bg-scrim" data-testid="write-scrim" @click="dismiss" />

    <!-- The shipping `WriteSheet` draws from a live plan and the state store;
         this page has neither, so the two phases #77 asks for are composed from
         the same elements and the same classes it uses. The preview, committed,
         expired and refused states are #78's. -->
    <section
      class="absolute top-0 left-1/2 z-10 flex max-h-4/5 w-sheet -translate-x-1/2 flex-col overflow-y-auto rounded-b-sheet border border-t-0 border-border bg-surface-raised p-5 pb-4 shadow-sheet"
      role="dialog"
      aria-modal="true"
      aria-labelledby="write-sheet-title"
      tabindex="-1"
      data-testid="write-sheet-panel"
    >
      <template v-if="scenario.phase === 'running'">
        <h2 id="write-sheet-title" class="text-title-3 text-ink" data-testid="write-sheet-title">
          {{ runningTitle }}
        </h2>
        <p class="mt-1 mb-3 text-small text-ink-muted">
          {{ preposition }} {{ agentName }} ·
          <span class="font-mono text-mono break-words">{{ scenario.targetPath }}</span>
        </p>

        <ol class="flex flex-col gap-2" data-testid="write-sheet-running">
          <li
            v-for="(step, index) in steps"
            :key="step.state"
            class="flex items-center gap-1.5 text-base"
            :class="index < currentStep ? 'text-ink-muted' : index === currentStep ? 'text-ink' : 'text-ink-subtle'"
            data-testid="write-step"
            :data-step="step.state"
            :data-current="index === currentStep"
          >
            <span class="flex w-5 justify-center">
              <Check v-if="index < currentStep" :size="20" :stroke-width="1.5" aria-hidden="true" />
              <span v-else-if="index === currentStep" class="w-12">
                <span class="block h-0.5 w-full animate-pulse rounded-pill bg-accent" aria-hidden="true" />
              </span>
            </span>
            <span>{{ step.label }}</span>
          </li>
        </ol>

        <p class="mt-4 text-small text-ink-subtle">
          A write cannot be cancelled once it starts. It finishes in a few seconds.
        </p>
      </template>

      <template v-else>
        <h2 id="write-sheet-title" class="text-title-3 text-ink" data-testid="write-sheet-title">{{ failedTitle }}</h2>
        <p class="mt-1 mb-3 text-small text-ink-muted">{{ scenario.resourceName }} {{ preposition }} {{ agentName }}</p>

        <p
          class="flex gap-1.5 border border-border border-l-2 border-l-status-broken bg-surface p-2 px-3"
          data-testid="write-failed"
        >
          <TriangleAlert :size="14" :stroke-width="1.5" class="mt-px shrink-0 text-status-broken" aria-hidden="true" />
          <span class="text-small text-ink-muted">
            <template v-if="scenario.backupId !== undefined">
              The write stopped at <strong class="font-medium text-ink">{{ failedStep }}</strong>. Its backup is kept,
              and Reveal opens it.
            </template>
            <template v-else>
              The write stopped at <strong class="font-medium text-ink">{{ failedStep }}</strong> before a backup was
              taken, so nothing was written.
            </template>
          </span>
        </p>

        <PlanRows :rows="failedRows" class="mt-3" />

        <footer class="mt-4 flex justify-end gap-1.5">
          <Button variant="ghost" size="md" data-testid="write-close" @click="emit('close')">Close</Button>
          <Button
            v-if="scenario.backupId !== undefined"
            variant="secondary"
            size="md"
            :title="REVEAL_BACKUP_TITLE"
            data-testid="write-reveal-backup"
          >
            Reveal backup
          </Button>
        </footer>
      </template>
    </section>
  </div>
</template>

<script setup lang="ts">
import { Check, TriangleAlert } from '@lucide/vue'
import { computed } from 'vue'

import PlanRows from '@/components/PlanRows/PlanRows.vue'
import Button from '@/components/ui/Button/Button.vue'
import { stepsFor, stepLabel, type PlanRow } from '@/derive/write-copy'

import { AGENT_NAMES } from './fixtures'
import { REVEAL_BACKUP_TITLE } from '../shared/no-ops'
import type { SheetScenario } from './views'

/**
 * The write sheet over the split view, in the two phases this screen exists to
 * settle: running, where it keeps its attached place while the split stays put
 * behind it, and failed, where it names the step that stopped.
 */
interface Props {
  scenario: SheetScenario
}

const props = defineProps<Props>()

const emit = defineEmits<{ close: [] }>()

const agentName = computed(() => AGENT_NAMES[props.scenario.agentId])

const preposition = computed(() => (props.scenario.operation === 'remove' ? 'from' : 'into'))

const steps = computed(() => stepsFor(props.scenario.operation))

/** Mid-write: the middle step, so completed steps sit above and pending ones below. */
const currentStep = computed(() => Math.floor(steps.value.length / 2))

const runningTitle = computed(
  () => `${props.scenario.operation === 'remove' ? 'Removing' : 'Installing'} ${props.scenario.resourceName}`,
)

const failedTitle = computed(() =>
  props.scenario.operation === 'remove' ? 'The remove did not finish' : 'The install did not finish',
)

const failedStep = computed(() => stepLabel(props.scenario.operation, props.scenario.failedStep ?? 'verify'))

const failedRows = computed<readonly PlanRow[]>(() => [
  { label: 'Step', value: failedStep.value },
  ...(props.scenario.backupId === undefined
    ? []
    : [{ label: 'Backup', value: props.scenario.backupId, isMono: true }]),
])

/** A write cannot be cancelled: while it runs, nothing dismisses the sheet. */
const dismiss = (): void => {
  if (props.scenario.phase === 'running') return
  emit('close')
}
</script>
