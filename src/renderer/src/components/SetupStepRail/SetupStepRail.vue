<template>
  <nav aria-label="Setup steps" data-testid="setup-step-rail">
    <ol class="flex flex-wrap items-center gap-x-4 gap-y-1">
      <li
        v-for="candidate in SETUP_STEPS"
        :key="candidate"
        class="flex items-center gap-1.5 text-small"
        :class="stepClass(candidate)"
        :aria-current="candidate === step ? 'step' : undefined"
        :data-testid="`setup-step-marker-${candidate}`"
      >
        <span class="tabular-nums">{{ candidate }}.</span>
        <span>{{ SETUP_STEP_TITLES[candidate] }}</span>
      </li>
    </ol>
  </nav>
</template>

<script setup lang="ts">
import { SETUP_STEPS, SETUP_STEP_TITLES, type SetupStep } from '../../derive/setup'

/**
 * The four steps in order, with the current one marked for sight and for a
 * screen reader. This is the progress the page header cannot carry without a
 * toolbar; it sits in the content column and scrolls with it.
 */
interface Props {
  step: SetupStep
}

const props = defineProps<Props>()

const stepClass = (candidate: SetupStep): string => {
  if (candidate === props.step) return 'font-medium text-ink'
  return candidate < props.step ? 'text-ink-muted' : 'text-ink-subtle'
}
</script>
