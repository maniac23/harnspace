<template>
  <div class="absolute inset-0 z-40" data-testid="write-sheet" :data-operation="scenario.operation" :data-phase="scenario.phase">
    <div class="absolute inset-0 bg-scrim" data-testid="write-scrim" @click="dismiss" />

    <!-- The shipping `WriteSheet` draws from a live plan and the state store;
         this page has neither, so every phase is composed from the same
         elements and the same classes it uses. The sheet is centred over the
         split, and its scrim stops at the navigation column. -->
    <section
      class="absolute top-0 left-1/2 z-10 flex max-h-4/5 w-sheet -translate-x-1/2 flex-col overflow-y-auto rounded-b-sheet border border-t-0 border-border bg-surface-raised p-5 pb-4 shadow-sheet"
      role="dialog"
      aria-modal="true"
      aria-labelledby="write-sheet-title"
      tabindex="-1"
      data-testid="write-sheet-panel"
    >
      <template v-if="scenario.phase === 'preview'">
        <h2 id="write-sheet-title" class="text-title-3 text-ink" data-testid="write-sheet-title">{{ previewTitle }}</h2>
        <p class="mt-1 mb-3 text-small text-ink-muted">
          {{ scenario.resourceName }} {{ preposition }} {{ agentName }}
        </p>

        <PlanRows :rows="previewRows" data-testid="write-preview" />

        <p
          v-if="isInstall && readersSentence !== ''"
          class="mt-3 text-small text-ink-subtle"
          data-testid="install-readers"
        >
          {{ readersSentence }}
        </p>

        <p v-if="isRemove" class="mt-3 text-small text-ink-muted" data-testid="remove-created-by">
          <template v-if="scenario.origin !== undefined">
            Created by Agent Hub, from <span class="font-mono text-mono">{{ scenario.origin }}</span
            >.
          </template>
          <template v-else>Created by another tool or a person — not Agent Hub.</template>
        </p>

        <p
          v-if="isRemove && removeReadersSentence !== ''"
          class="mt-3 flex gap-1.5 border border-border border-l-2 border-l-status-drifted bg-surface p-2 px-3"
          data-testid="remove-readers"
        >
          <TriangleAlert :size="14" :stroke-width="1.5" class="mt-px shrink-0 text-status-drifted" aria-hidden="true" />
          <span class="text-small text-ink-muted">{{ removeReadersSentence }}</span>
        </p>

        <PlanConflicts
          v-if="conflictFacts.length > 0"
          :conflicts="conflictFacts"
          test-id="write-blocked"
          class="mt-3"
        />

        <div
          v-if="isRemove && conflictFacts.length === 0"
          class="mt-3 max-h-1/2 overflow-y-auto border border-border bg-surface"
          data-testid="remove-paths"
          aria-label="Paths to be deleted"
        >
          <div
            v-for="path in shownRemovePaths"
            :key="path"
            class="border-b border-border px-3 py-1.5 font-mono text-mono break-words text-ink-muted last:border-b-0"
            data-testid="remove-path"
          >
            {{ path }}
          </div>
          <p v-if="hiddenRemovePaths > 0" class="px-3 py-1.5 text-small text-ink-subtle" data-testid="remove-paths-more">
            and {{ hiddenRemovePaths }} more
          </p>
        </div>

        <p v-if="isRemove && conflictFacts.length === 0" class="mt-3 text-small text-ink-subtle">
          A backup of these paths is taken before anything is deleted.
        </p>

        <div v-if="warningCopy.length > 0" class="mt-3 flex flex-col gap-2">
          <p
            v-for="copy in warningCopy"
            :key="copy"
            class="flex gap-1.5 border border-border border-l-2 border-l-border-strong bg-surface p-2 px-3"
          >
            <Info :size="14" :stroke-width="1.5" class="mt-px shrink-0 text-ink-subtle" aria-hidden="true" />
            <span class="text-small text-ink-muted">{{ copy }}</span>
          </p>
        </div>

        <footer class="mt-4 flex justify-end gap-1.5">
          <Button variant="ghost" size="md" data-testid="write-cancel" @click="emit('close')">Cancel</Button>
          <Button
            v-if="conflictFacts.length > 0"
            variant="secondary"
            size="md"
            :title="REVEAL_TITLE"
            data-testid="write-reveal"
          >
            Reveal in Finder
          </Button>
          <Button
            v-else-if="isInstall"
            size="md"
            data-testid="install-confirm"
            @click="emit('execute')"
            >Install</Button
          >
          <Button
            v-else
            variant="destructive"
            size="md"
            data-testid="remove-confirm"
            @click="emit('execute')"
            >{{ removeConfirmLabel }}</Button
          >
        </footer>
      </template>

      <template v-else-if="scenario.phase === 'running'">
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

      <template v-else-if="scenario.phase === 'failed'">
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

      <template v-else>
        <h2 id="write-sheet-title" class="text-title-3 text-ink" data-testid="write-sheet-title">{{ committedTitle }}</h2>
        <p class="mt-1 mb-3 text-small text-ink-muted" data-testid="write-committed">
          <template v-if="isRemove">
            {{ scenario.resourceName }} is no longer installed for {{ agentName }}.
          </template>
          <template v-else>
            {{ scenario.resourceName }} is now Managed for {{ agentName }}.
          </template>
        </p>

        <PlanRows :rows="committedRows" />

        <p v-if="isInstall && readersSentence !== ''" class="mt-3 text-small text-ink-subtle">
          {{ readersSentence }}
        </p>
        <p v-if="isInstall" class="mt-3 text-small text-ink-subtle">
          The list updates when the scan that follows the write lands.
        </p>
        <p v-else class="mt-3 text-small text-ink-subtle">
          The backup taken before the removal is in Settings → Backups.
        </p>

        <footer class="mt-4 flex justify-end">
          <Button variant="secondary" size="md" data-testid="write-done" @click="emit('close')">Done</Button>
        </footer>
      </template>
    </section>
  </div>
</template>

<script setup lang="ts">
import { Check, Info, TriangleAlert } from '@lucide/vue'
import { computed } from 'vue'

import PlanConflicts from '@/components/PlanConflicts/PlanConflicts.vue'
import PlanRows from '@/components/PlanRows/PlanRows.vue'
import Button from '@/components/ui/Button/Button.vue'
import { formatBytes } from '@/derive/format'
import {
  CONFLICT_COPY,
  PATH_LIST_CAP,
  stepLabel,
  stepsFor,
  targetStatusLabel,
  WARNING_COPY,
  type PlanRow,
} from '@/derive/write-copy'
import type { WriteConflict } from '../../../../src/shared/write'

import { AGENT_NAMES } from './fixtures'
import { REVEAL_BACKUP_TITLE, REVEAL_TITLE } from '../shared/no-ops'
import type { SheetScenario } from './views'

/**
 * The write sheet over the split view, in the phases this screen exists to
 * settle: the preview a user reads, a blocked preview with no Install, the
 * journal's own steps while it runs, the failure that names its step, and the
 * outcome. Restore's sheet lives at `Settings → Backups`, not here.
 */
interface Props {
  scenario: SheetScenario
}

const props = defineProps<Props>()

const emit = defineEmits<{ close: []; execute: [] }>()

const agentName = computed(() => AGENT_NAMES[props.scenario.agentId])

const isInstall = computed(() => props.scenario.operation === 'install')
const isRemove = computed(() => props.scenario.operation === 'remove')

const preposition = computed(() => (isRemove.value ? 'from' : 'into'))

const steps = computed(() => stepsFor(props.scenario.operation))

/** Mid-write: the middle step, so completed steps sit above and pending ones below. */
const currentStep = computed(() => Math.floor(steps.value.length / 2))

const previewTitle = computed(() => (isRemove.value ? 'Remove skill' : 'Install skill'))

const runningTitle = computed(
  () => `${isRemove.value ? 'Removing' : 'Installing'} ${props.scenario.resourceName}`,
)

const failedTitle = computed(() =>
  isRemove.value ? 'The remove did not finish' : 'The install did not finish',
)

const committedTitle = computed(() => (isRemove.value ? 'Removed' : 'Installed'))

const failedStep = computed(() => stepLabel(props.scenario.operation, props.scenario.failedStep ?? 'verify'))

const conflictFacts = computed<readonly WriteConflict[]>(() =>
  (props.scenario.conflicts ?? []).map((code) => ({ code, message: CONFLICT_COPY[code] })),
)

const warningCopy = computed(() => (props.scenario.warnings ?? []).map((code) => WARNING_COPY[code]))

const contentsLabel = computed(() => {
  const count = props.scenario.fileCount ?? 0
  return `${count} ${count === 1 ? 'file' : 'files'} · ${formatBytes(props.scenario.totalBytes ?? 0)}`
})

const previewRows = computed<readonly PlanRow[]>(() => {
  const current = props.scenario
  if (isRemove.value) {
    const count = removePaths.value.length
    return [
      { label: 'Target', value: current.targetPath, isMono: true, testId: 'remove-target-path' },
      { label: 'Paths', value: `${count} ${count === 1 ? 'path' : 'paths'} will be deleted`, testId: 'remove-paths-count' },
    ]
  }

  return [
    { label: 'Target agent', value: agentName.value },
    { label: 'Target', value: current.targetPath, isMono: true, testId: 'install-target-path' },
    ...(conflictFacts.value.length > 0 ? [] : [{ label: 'Contents', value: contentsLabel.value, testId: 'install-contents' }]),
    {
      label: 'Target status',
      value: `${targetStatusLabel(current.targetStatus ?? 'absent')} · as of the last scan`,
      testId: 'install-target-status',
    },
  ]
})

const removePaths = computed<readonly string[]>(() => props.scenario.removePaths ?? [])
const shownRemovePaths = computed(() => removePaths.value.slice(0, PATH_LIST_CAP))
const hiddenRemovePaths = computed(() => Math.max(removePaths.value.length - PATH_LIST_CAP, 0))

const joinNames = (names: readonly string[]): string =>
  names.length === 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`

/** The agents that read a folder, once each, in the fixture's order. */
const readerNames = computed(() => [
  ...new Set((props.scenario.otherReaders ?? []).map((agentId) => AGENT_NAMES[agentId])),
])

const readersSentence = computed(() => {
  const names = readerNames.value
  if (names.length === 0) return ''
  const pronoun = names.length === 1 ? 'it' : 'each of them'
  return `${joinNames(names)} also ${names.length === 1 ? 'reads' : 'read'} this folder, so the new skill will show up for ${pronoun}.`
})

const removeReadersSentence = computed(() => {
  const names = readerNames.value
  if (names.length === 0) return ''
  return `${joinNames(names)} also ${names.length === 1 ? 'reads' : 'read'} this folder. Removing it deletes the files ${names.length === 1 ? 'it loads' : 'they load'} as well, and Agent Hub cannot remove a copy for one agent and keep it for another.`
})

const removeConfirmLabel = computed(() => (readerNames.value.length > 0 ? 'Remove anyway' : 'Remove'))

const failedRows = computed<readonly PlanRow[]>(() => [
  { label: 'Step', value: failedStep.value },
  ...(props.scenario.backupId === undefined
    ? []
    : [{ label: 'Backup', value: props.scenario.backupId, isMono: true }]),
])

const committedRows = computed<readonly PlanRow[]>(() => {
  if (isRemove.value) {
    return [{ label: 'Paths deleted', value: String(removePaths.value.length), testId: 'remove-paths-deleted' }]
  }
  return [
    { label: 'Target', value: props.scenario.targetPath, isMono: true, testId: 'install-target-path' },
    { label: 'Contents', value: contentsLabel.value, testId: 'install-contents' },
  ]
})

/** A write cannot be cancelled: while it runs, nothing dismisses the sheet. */
const dismiss = (): void => {
  if (props.scenario.phase === 'running') return
  emit('close')
}
</script>
