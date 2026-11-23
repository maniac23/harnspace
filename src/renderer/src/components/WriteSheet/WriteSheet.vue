<template>
  <div
    class="fixed inset-0 z-40"
    data-testid="write-sheet"
    :data-operation="sheet.request.operation"
    :data-phase="sheet.kind"
  >
    <div class="absolute inset-0 bg-scrim" data-testid="write-scrim" @click="dismiss" />

    <section
      ref="panel"
      class="absolute top-0 left-1/2 z-10 flex max-h-4/5 w-(--ah-size-sheet-width) -translate-x-1/2 flex-col overflow-y-auto rounded-b-2xl border border-t-0 border-border bg-surface-raised p-(--ah-space-7) pb-(--ah-space-6) shadow-sheet"
      role="dialog"
      aria-modal="true"
      aria-labelledby="write-sheet-title"
      tabindex="-1"
      data-testid="write-sheet-panel"
      @keydown.esc.stop.prevent="onEscape"
    >
      <template v-if="sheet.kind === 'preview' && sheet.request.operation === 'remove'">
        <h2 id="write-sheet-title" class="text-title-3 text-text" data-testid="write-sheet-title">Remove skill</h2>
        <p class="mt-(--ah-space-2) mb-(--ah-space-6) text-small text-text-muted">
          {{ sheet.plan.resourceName }} from {{ agentName }}
        </p>

        <PlanConflicts
          v-if="sheet.plan.conflicts.length > 0"
          :conflicts="sheet.plan.conflicts"
          test-id="remove-blocked"
        />

        <template v-else>
          <PlanRows :rows="removeRows" class="mb-(--ah-space-5)" />

          <p class="mb-(--ah-space-4) text-small text-text-muted" data-testid="remove-created-by">
            <template v-if="sheet.plan.origin !== undefined">
              Created by Agent Hub, from
              <span class="font-mono text-mono">{{ sheet.plan.origin.path }}</span>.
            </template>
            <template v-else>Created by another tool or a person — not Agent Hub.</template>
          </p>

          <p
            v-if="removeReadersSentence !== ''"
            class="mb-(--ah-space-4) flex gap-(--ah-space-3) border border-border border-l-2 border-l-status-drifted bg-surface p-(--ah-space-4) px-(--ah-space-5)"
            data-testid="remove-readers"
          >
            <TriangleAlert
              class="mt-px size-(--ah-type-caption-size) shrink-0 text-status-drifted"
              aria-hidden="true"
            />
            <span class="text-small text-text-muted">{{ removeReadersSentence }}</span>
          </p>

          <div
            class="max-h-1/2 overflow-y-auto border border-border bg-surface"
            data-testid="remove-paths"
            aria-label="Paths to be deleted"
          >
            <div
              v-for="path in shownRemovePaths"
              :key="path"
              class="border-b border-border px-(--ah-space-4) py-(--ah-space-2) font-mono text-mono break-words text-text-muted last:border-b-0"
              data-testid="remove-path"
            >
              {{ path }}
            </div>
            <p
              v-if="hiddenRemovePaths > 0"
              class="px-(--ah-space-4) py-(--ah-space-2) text-small text-text-subtle"
              data-testid="remove-paths-more"
            >
              and {{ hiddenRemovePaths }} more
            </p>
          </div>

          <p class="mt-(--ah-space-4) text-small text-text-subtle">
            A backup of these paths is taken before anything is deleted.
          </p>
        </template>

        <footer class="mt-(--ah-space-6) flex justify-end gap-(--ah-space-3)">
          <Button variant="ghost" size="md" data-testid="remove-cancel" @click="emit('close')">Cancel</Button>
          <Button
            v-if="sheet.plan.conflicts.length > 0"
            variant="secondary"
            size="md"
            data-testid="remove-reveal"
            @click="emit('reveal')"
            >Reveal in Finder</Button
          >
          <Button v-else variant="destructive" size="md" data-testid="remove-confirm" @click="emit('execute')">{{
            readerAgentNames.length > 0 ? 'Remove anyway' : 'Remove'
          }}</Button>
        </footer>
      </template>

      <template v-else-if="sheet.kind === 'preview'">
        <h2 id="write-sheet-title" class="text-title-3 text-text" data-testid="write-sheet-title">Install skill</h2>
        <p class="mt-(--ah-space-2) mb-(--ah-space-6) text-small text-text-muted">
          {{ sheet.plan.resourceName }} into {{ agentName }}
        </p>

        <PlanRows :rows="installPreviewRows" class="mb-(--ah-space-5)" />

        <p
          v-if="readersSentence !== ''"
          class="mb-(--ah-space-4) text-small text-text-subtle"
          data-testid="install-readers"
        >
          {{ readersSentence }}
        </p>

        <PlanConflicts
          v-if="sheet.plan.conflicts.length > 0"
          :conflicts="sheet.plan.conflicts"
          test-id="install-blocked"
        />

        <div v-if="sheet.plan.warnings.length > 0" class="mt-(--ah-space-4) flex flex-col gap-(--ah-space-3)">
          <p
            v-for="copy in warningCopy"
            :key="copy"
            class="flex gap-(--ah-space-3) border border-border border-l-2 border-l-border-strong bg-surface p-(--ah-space-4) px-(--ah-space-5)"
          >
            <Info class="mt-px size-(--ah-type-caption-size) shrink-0 text-text-subtle" aria-hidden="true" />
            <span class="text-small text-text-muted">{{ copy }}</span>
          </p>
        </div>

        <footer class="mt-(--ah-space-6) flex justify-end gap-(--ah-space-3)">
          <Button variant="ghost" size="md" data-testid="install-cancel" @click="emit('close')">Cancel</Button>
          <Button
            v-if="sheet.plan.conflicts.length > 0"
            variant="secondary"
            size="md"
            data-testid="install-reveal"
            @click="emit('reveal')"
            >Reveal in Finder</Button
          >
          <Button v-else size="md" data-testid="install-confirm" @click="emit('execute')">Install</Button>
        </footer>
      </template>

      <template v-else-if="sheet.kind === 'running'">
        <h2 id="write-sheet-title" class="text-title-3 text-text" data-testid="write-sheet-title">
          {{ isRemove ? `Removing ${sheet.plan.resourceName}` : `Installing ${sheet.plan.resourceName}` }}
        </h2>
        <p class="mt-(--ah-space-2) mb-(--ah-space-5) text-small text-text-muted">
          {{ isRemove ? 'from' : 'into' }} {{ agentName }} ·
          <span class="font-mono text-mono break-words">{{ displayTargetPath(sheet.plan) }}</span>
        </p>

        <ol class="flex flex-col gap-(--ah-space-4)" data-testid="write-sheet-running">
          <li
            v-for="(step, index) in steps"
            :key="step.state"
            class="flex items-center gap-(--ah-space-3) text-base"
            :class="index < currentStep ? 'text-text-muted' : index === currentStep ? 'text-text' : 'text-text-subtle'"
            data-testid="write-step"
            :data-step="step.state"
            :data-current="index === currentStep"
          >
            <span class="flex w-(--ah-size-control-sm) justify-center">
              <Check v-if="index < currentStep" class="size-(--ah-size-control-sm)" aria-hidden="true" />
              <span v-else-if="index === currentStep" class="w-(--ah-space-11)">
                <span class="block h-(--ah-space-1) w-full animate-pulse rounded-pill bg-accent" aria-hidden="true" />
              </span>
            </span>
            <span>{{ step.label }}</span>
          </li>
        </ol>

        <p class="mt-(--ah-space-6) text-small text-text-subtle">
          A write cannot be cancelled once it starts. It finishes in a few seconds.
        </p>
      </template>

      <template v-else-if="sheet.kind === 'committed' && isRemove">
        <h2 id="write-sheet-title" class="text-title-3 text-text" data-testid="write-sheet-title">Removed</h2>
        <p class="mt-(--ah-space-2) mb-(--ah-space-6) text-small text-text-muted" data-testid="remove-committed">
          {{ sheet.plan.resourceName }} is no longer installed for {{ agentName }}.
        </p>

        <PlanRows :rows="removedRows" class="mb-(--ah-space-5)" />

        <p class="text-small text-text-subtle">The backup taken before the removal is in Settings → Backups.</p>

        <footer class="mt-(--ah-space-6) flex justify-end">
          <Button variant="secondary" size="md" data-testid="remove-done" @click="emit('close')">Done</Button>
        </footer>
      </template>

      <template v-else-if="sheet.kind === 'committed'">
        <h2 id="write-sheet-title" class="text-title-3 text-text" data-testid="write-sheet-title">Installed</h2>
        <p class="mt-(--ah-space-2) mb-(--ah-space-6) text-small text-text-muted" data-testid="install-committed">
          {{ sheet.plan.resourceName }} is now Managed for {{ agentName }}.
        </p>

        <PlanRows :rows="committedRows" class="mb-(--ah-space-5)" />

        <p v-if="readersSentence !== ''" class="mb-(--ah-space-4) text-small text-text-subtle">
          {{ readersSentence }}
        </p>
        <p class="text-small text-text-subtle">The list updates when the scan that follows the write lands.</p>

        <footer class="mt-(--ah-space-6) flex justify-end">
          <Button variant="secondary" size="md" data-testid="install-done" @click="emit('close')">Done</Button>
        </footer>
      </template>

      <template v-else-if="sheet.kind === 'failed'">
        <h2 id="write-sheet-title" class="text-title-3 text-text" data-testid="write-sheet-title">
          {{ isRemove ? 'The remove did not finish' : 'The install did not finish' }}
        </h2>
        <p class="mt-(--ah-space-2) mb-(--ah-space-5) text-small text-text-muted">
          {{ sheet.plan.resourceName }} {{ isRemove ? 'from' : 'into' }} {{ agentName }}
        </p>

        <p
          class="flex gap-(--ah-space-3) border border-border border-l-2 border-l-status-broken bg-surface p-(--ah-space-4) px-(--ah-space-5)"
          :data-testid="isRemove ? 'remove-failed' : 'install-failed'"
        >
          <TriangleAlert class="mt-px size-(--ah-type-caption-size) shrink-0 text-status-broken" aria-hidden="true" />
          <span class="text-small text-text-muted">
            <template v-if="sheet.backupId !== undefined">
              The write stopped at
              <strong class="font-medium text-text">{{ stepLabel(operation, sheet.step) }}</strong>. Its backup is kept,
              and Reveal opens it.
            </template>
            <template v-else>
              The write stopped at
              <strong class="font-medium text-text">{{ stepLabel(operation, sheet.step) }}</strong> before a backup was
              taken, so nothing was {{ isRemove ? 'deleted' : 'written' }}.
            </template>
          </span>
        </p>

        <PlanRows :rows="failedRows" class="mt-(--ah-space-5)" />

        <footer class="mt-(--ah-space-6) flex justify-end gap-(--ah-space-3)">
          <Button
            variant="ghost"
            size="md"
            :data-testid="isRemove ? 'remove-close' : 'install-close'"
            @click="emit('close')"
            >Close</Button
          >
          <Button
            v-if="sheet.backupId !== undefined"
            variant="secondary"
            size="md"
            :data-testid="isRemove ? 'remove-reveal-backup' : 'install-reveal-backup'"
            @click="emit('reveal-backup', sheet.backupId)"
            >Reveal backup</Button
          >
        </footer>
      </template>

      <template v-else-if="sheet.kind === 'expired'">
        <h2 id="write-sheet-title" class="text-title-3 text-text" data-testid="write-sheet-title">
          This preview expired
        </h2>
        <p
          class="mt-(--ah-space-2) mb-(--ah-space-6) text-small text-text-muted"
          :data-testid="isRemove ? 'remove-expired' : 'install-expired'"
        >
          The plan was used already, replaced by a newer scan or another write, or ten minutes old, so nothing was
          {{ isRemove ? 'deleted' : 'written' }}.
        </p>

        <PlanRows v-if="expiredRows.length > 0" :rows="expiredRows" class="mb-(--ah-space-5)" />

        <p class="text-small text-text-subtle">{{ previewAgainCopy }}</p>

        <footer class="mt-(--ah-space-6) flex justify-end gap-(--ah-space-3)">
          <Button
            variant="ghost"
            size="md"
            :data-testid="isRemove ? 'remove-cancel' : 'install-cancel'"
            @click="emit('close')"
            >Cancel</Button
          >
          <Button
            size="md"
            :data-testid="isRemove ? 'remove-preview-again' : 'install-preview-again'"
            @click="emit('preview-again')"
            >Preview again</Button
          >
        </footer>
      </template>

      <template v-else-if="sheet.kind === 'refused'">
        <h2 id="write-sheet-title" class="text-title-3 text-text" data-testid="write-sheet-title">
          {{ isRemove ? 'This Installation could not be prepared' : 'This skill could not be prepared' }}
        </h2>
        <p
          class="mt-(--ah-space-2) mb-(--ah-space-6) text-small text-text-muted"
          :data-testid="isRemove ? 'remove-refused' : 'install-refused'"
        >
          {{ refusedCopy }}
        </p>

        <footer class="mt-(--ah-space-6) flex justify-end gap-(--ah-space-3)">
          <Button
            variant="ghost"
            size="md"
            :data-testid="isRemove ? 'remove-cancel' : 'install-cancel'"
            @click="emit('close')"
            >Cancel</Button
          >
          <Button
            size="md"
            :data-testid="isRemove ? 'remove-preview-again' : 'install-preview-again'"
            @click="emit('preview-again')"
            >Preview again</Button
          >
        </footer>
      </template>
    </section>
  </div>
</template>

<script setup lang="ts">
import { Check, Info, TriangleAlert } from '@lucide/vue'
import { computed, onMounted, ref } from 'vue'

import type { AgentId } from '../../../../shared/agents'
import type { WriteOperation, WritePlan } from '../../../../shared/write'
import type { WriteSheetState } from '../../composables/useWriteFlow'
import { agentDisplayName } from '../../derive/agents'
import { formatBytes } from '../../derive/format'
import {
  REMOVE_PATH_CAP,
  refusalCopy,
  stepIndex,
  stepLabel,
  stepsFor,
  targetStatusLabel,
  WARNING_COPY,
  type PlanRow,
  type WriteStepLabel,
} from '../../derive/write-copy'
import { useAppStateStore } from '../../stores/app-state'
import PlanConflicts from '../PlanConflicts/PlanConflicts.vue'
import PlanRows from '../PlanRows/PlanRows.vue'
import Button from '../ui/Button/Button.vue'

/**
 * The write sheet (`skills-ux.md`, Install and Remove): the plan, a blocked
 * plan with no execute step, the journal's own steps while writing, the
 * outcome, and the expired preview. Install and remove share every state
 * because the handshake is the same; only the preview's facts and the steps a
 * remove skips differ.
 */
interface Props {
  sheet: WriteSheetState
}

const props = defineProps<Props>()

const emit = defineEmits<{
  close: []
  execute: []
  'preview-again': []
  reveal: []
  'reveal-backup': [backupId: string]
}>()

const store = useAppStateStore()
const panel = ref<HTMLElement | null>(null)

/** Cancel is the default on a remove, so Enter never deletes anything. */
onMounted(() => {
  if (props.sheet.kind === 'preview' && props.sheet.request.operation === 'remove') {
    panel.value?.querySelector<HTMLElement>('[data-testid="remove-cancel"]')?.focus()
    return
  }
  panel.value?.focus()
})

const operation = computed<WriteOperation>(() => props.sheet.request.operation)
const isRemove = computed(() => operation.value === 'remove')

const planOf = computed<WritePlan | undefined>(() => ('plan' in props.sheet ? props.sheet.plan : undefined))

const agentId = computed<AgentId | undefined>(() => {
  const plan = planOf.value
  if (plan !== undefined) return plan.agentId
  const request = props.sheet.request
  return request.operation === 'install' ? request.agentId : request.installation.agentId
})

const agentName = computed(() =>
  agentId.value === undefined ? '' : agentDisplayName(store.state?.adapters ?? [], agentId.value),
)

const contentsOf = (plan: WritePlan): string =>
  `${plan.fileCount} ${plan.fileCount === 1 ? 'file' : 'files'} · ${formatBytes(plan.totalBytes)}`

/**
 * The plan's target is an absolute path because execution resolves it; the
 * sheet shows it the way every other path in the app reads, against the
 * descriptor's home-relative source (`skills-ux.md`).
 */
const displayTargetPath = (plan: WritePlan): string => {
  const source = store.state?.adapters
    .find((adapter) => adapter.agentId === plan.agentId)
    ?.sources.find((candidate) => candidate.id === plan.sourceId)
  const name = plan.targetPath.split('/').pop() ?? plan.targetPath
  return source === undefined ? plan.targetPath : `${source.path}/${name}`
}

const agentRow = (id: AgentId): PlanRow => ({
  label: 'Target agent',
  value: agentDisplayName(store.state?.adapters ?? [], id),
})
const targetRow = (plan: WritePlan): PlanRow => ({
  label: 'Target',
  value: displayTargetPath(plan),
  isMono: true,
  testId: 'install-target-path',
})
const contentsRow = (plan: WritePlan): PlanRow => ({
  label: 'Contents',
  value: contentsOf(plan),
  testId: 'install-contents',
})

/**
 * A blocked plan never sized the source, so it shows no Contents row rather
 * than claiming "0 files · 0 B" about a folder it never read.
 */
const installPreviewRows = computed<readonly PlanRow[]>(() => {
  const sheet = props.sheet
  if (sheet.kind !== 'preview' || sheet.request.operation === 'remove') return []
  return [
    agentRow(sheet.request.agentId),
    targetRow(sheet.plan),
    ...(sheet.plan.conflicts.length > 0 ? [] : [contentsRow(sheet.plan)]),
    {
      label: 'Target status',
      value: `${targetStatusLabel(sheet.plan.targetStatus)} · as of the last scan`,
      testId: 'install-target-status',
    },
  ]
})

/**
 * Every path the remove deletes. The target itself is the Target row above, so
 * the root directory entry is not repeated; nested directories, files and a
 * root symlink all are, because the write deletes each of them.
 */
const removePaths = computed<readonly string[]>(() => {
  const plan = planOf.value
  if (plan === undefined || plan.kind !== 'remove') return []
  const target = displayTargetPath(plan)
  return plan.entries
    .filter((entry) => !(entry.type === 'dir' && entry.path === ''))
    .map((entry) => (entry.path === '' ? target : `${target}/${entry.path}`))
})

const shownRemovePaths = computed(() => removePaths.value.slice(0, REMOVE_PATH_CAP))
const hiddenRemovePaths = computed(() => Math.max(removePaths.value.length - REMOVE_PATH_CAP, 0))

const removeRows = computed<readonly PlanRow[]>(() => {
  const plan = planOf.value
  if (plan === undefined) return []
  const count = removePaths.value.length
  return [
    { label: 'Target', value: displayTargetPath(plan), isMono: true, testId: 'remove-target-path' },
    {
      label: 'Paths',
      value: `${count} ${count === 1 ? 'path' : 'paths'} will be deleted`,
      testId: 'remove-paths-count',
    },
  ]
})

const committedRows = computed<readonly PlanRow[]>(() => {
  const sheet = props.sheet
  return sheet.kind === 'committed' ? [targetRow(sheet.plan), contentsRow(sheet.plan)] : []
})

const removedRows = computed<readonly PlanRow[]>(() => {
  const sheet = props.sheet
  if (sheet.kind !== 'committed') return []
  const count = removePaths.value.length
  return [{ label: 'Paths deleted', value: String(count), testId: 'remove-paths-deleted' }]
})

const failedRows = computed<readonly PlanRow[]>(() => {
  const sheet = props.sheet
  if (sheet.kind !== 'failed') return []
  return [
    { label: 'Step', value: stepLabel(operation.value, sheet.step) },
    ...(sheet.backupId === undefined ? [] : [{ label: 'Backup', value: sheet.backupId, isMono: true }]),
  ]
})

const expiredRows = computed<readonly PlanRow[]>(() => {
  const sheet = props.sheet
  if (sheet.kind !== 'expired' || sheet.plan === undefined) return []
  return [agentRow(sheet.plan.agentId), targetRow(sheet.plan)]
})

const warningCopy = computed(() => (planOf.value?.warnings ?? []).map((warning) => WARNING_COPY[warning.code]))

const joinNames = (names: readonly string[]): string =>
  names.length === 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`

/** The agents that read the same folder, once each, in the plan's order. */
const readerAgentNames = computed(() => [
  ...new Set(
    (planOf.value?.otherReaders ?? []).map((reader) => agentDisplayName(store.state?.adapters ?? [], reader.agentId)),
  ),
])

/** The install preview's "other agents read this folder" sentence. */
const readersSentence = computed(() => {
  const names = readerAgentNames.value
  if (names.length === 0) return ''
  const pronoun = names.length === 1 ? 'it' : 'each of them'
  return `${joinNames(names)} also ${names.length === 1 ? 'reads' : 'read'} this folder, so the new skill will show up for ${pronoun}.`
})

/**
 * The remove preview's warning names every other agent that reads the folder.
 * It is a warning, not a conflict: deleting a shared copy is the user's call,
 * and hiding the fact would make the removal a surprise.
 */
const removeReadersSentence = computed(() => {
  const names = readerAgentNames.value
  if (names.length === 0) return ''
  return `${joinNames(names)} also ${names.length === 1 ? 'reads' : 'read'} this folder. Removing it deletes the files ${names.length === 1 ? 'it loads' : 'they load'} as well, and Agent Hub cannot remove a copy for one agent and keep it for another.`
})

const steps = computed<readonly WriteStepLabel[]>(() => stepsFor(operation.value))

/** The journal state the sheet is showing; the reply ends the display, not an event. */
const currentStep = computed(() => {
  const sheet = props.sheet
  if (sheet.kind !== 'running') return 0
  const progress = store.writeProgress
  if (progress === null || progress.planId !== sheet.planId) return 0
  return stepIndex(steps.value, progress.state)
})

const refusedCopy = computed(() =>
  props.sheet.kind === 'refused' ? refusalCopy(operation.value, props.sheet.code) : '',
)

/** A remove asks nothing again; a path install asks for the folder again. */
const previewAgainCopy = computed(() => {
  if (isRemove.value) return 'Previewing again reads the same Installation again.'
  const request = props.sheet.request
  return request.operation === 'install' && request.from !== undefined
    ? 'Previewing again copies from the same Installation.'
    : 'Previewing again asks you to choose the folder a second time.'
})

/** Every dismissal is refused while a write is running, because it cannot be cancelled. */
const dismiss = (): void => {
  if (props.sheet.kind === 'running') return
  emit('close')
}

const onEscape = dismiss
</script>
