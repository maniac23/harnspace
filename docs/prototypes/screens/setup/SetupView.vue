<template>
  <div class="min-h-0 flex-1 overflow-y-auto" data-scroller data-testid="setup-scroll">
    <div class="mx-auto flex w-full max-w-3xl flex-col gap-6 px-8 pt-8 pb-12">
      <PageHeader :title="SETUP_STEP_TITLES[step]">
        <template #breadcrumbs>
          <span>Setup</span>
          <span class="px-1.5">›</span>
          <span>Step {{ step }} of {{ SETUP_STEP_COUNT }}</span>
        </template>
        <template #description>{{ STEP_REASONS[step] }}</template>
        <template #actions>
          <Button
            variant="ghost"
            size="md"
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
        Finishing or skipping changes only the completion flag: the last scan, agent selection, theme, index and
        backups are all kept. Nothing is deleted.
      </Notice>

      <StepRail :step="step" />

      <DisclosureStep v-if="step === 1" />
      <AgentsStep v-else-if="step === 2" />
      <ThemeStep v-else-if="step === 3" />
      <ScanStep v-else />

      <div class="flex flex-col gap-3 border-t border-border pt-5" data-testid="setup-actions">
        <Notice v-if="blockedReason !== null" tone="warning" data-testid="setup-blocked-reason">
          {{ blockedReason }}
        </Notice>

        <div class="flex items-center gap-3">
          <Button v-if="step > 1" variant="ghost" data-testid="setup-back" @click="goBack">Back</Button>
          <span class="flex-1" />
          <Button
            v-if="step < LAST_SETUP_STEP"
            :disabled="!canContinue"
            data-testid="setup-next"
            @click="goNext"
          >
            Continue
          </Button>
          <Button v-else data-testid="setup-finish" @click="finish">Finish setup</Button>
        </div>

        <p class="text-caption text-ink-subtle">
          Skip setup finishes with the same Dashboard as Finish setup, records the same completion, and keeps the
          choices already made.
        </p>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import Button from '@/components/ui/Button/Button.vue'
import Notice from '@/components/ui/Notice/Notice.vue'
import PageHeader from '@/components/ui/PageHeader/PageHeader.vue'
import {
  FIRST_SETUP_STEP,
  LAST_SETUP_STEP,
  parseSetupStep,
  SETUP_STEP_COUNT,
  SETUP_STEP_TITLES,
  SETUP_STEPS,
  type SetupStep,
} from '@/derive/setup'

import AgentsStep from './AgentsStep.vue'
import DisclosureStep from './DisclosureStep.vue'
import ScanStep from './ScanStep.vue'
import StepRail from './StepRail.vue'
import ThemeStep from './ThemeStep.vue'
import { useSetupPrototypeStore } from './store'
import { STEP_REASONS } from './views'

/**
 * The sequence: disclosure, then selection, then theme, then one scan. The step
 * is the route (`renderer-host.md`), so Back, Continue and a state chosen in the
 * bar all move the same address rather than a local `index`.
 *
 * Continue is blocked only when there is something to select and nothing is
 * selected; a machine with no agents still finishes, because a Dashboard of
 * zeroes with an explanation is a real end state (`scope.md`, Setup).
 */
const store = useSetupPrototypeStore()
const route = useRoute()
const router = useRouter()

const step = computed<SetupStep>(() => parseSetupStep(route.params.step) ?? FIRST_SETUP_STEP)

const isReEntry = computed(() => route.query.restart === '1')

const blockedReason = computed<string | null>(() => {
  if (step.value !== 2) return null
  if (store.availableAgents.length === 0) return null
  if (store.selection.length > 0) return null
  return 'Select at least one agent to continue. With none selected there is nothing to read; Skip setup still finishes, and the Dashboard explains the zeroes.'
})

const canContinue = computed(() => blockedReason.value === null)

watch(
  () => route.params.step,
  (raw) => {
    if (parseSetupStep(raw) === null) {
      void router.replace({ path: `/setup/${FIRST_SETUP_STEP}`, query: route.query })
    }
  },
  { immediate: true },
)

/**
 * A state chosen in the bar is a whole screen, including its step. Selecting
 * one replaces the address; moving with Back or Continue keeps the address's
 * own query so a re-run stays a re-run.
 */
watch(
  () => store.revision,
  () => {
    const query = store.state === 're-entry' ? { restart: '1' } : {}
    void router.replace({ path: `/setup/${store.facts.step}`, query })
  },
)

const goNext = (): void => {
  if (!canContinue.value) return

  const next = SETUP_STEPS.find((candidate) => candidate === step.value + 1)
  if (next === undefined) return
  void router.push({ path: `/setup/${next}`, query: route.query })
}

const goBack = (): void => {
  const previous = SETUP_STEPS.find((candidate) => candidate === step.value - 1)
  if (previous === undefined) return
  void router.push({ path: `/setup/${previous}`, query: route.query })
}

const finish = (): void => {
  void router.replace('/dashboard')
}
</script>
