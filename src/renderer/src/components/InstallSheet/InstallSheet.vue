<template>
  <div class="fixed inset-0 z-40" data-testid="install-sheet" :data-phase="sheet.kind">
    <div class="absolute inset-0 bg-scrim" data-testid="install-scrim" @click="dismiss" />

    <section
      ref="panel"
      class="absolute top-0 left-1/2 z-10 flex max-h-4/5 w-(--ah-size-sheet-width) -translate-x-1/2 flex-col overflow-y-auto rounded-b-2xl border border-t-0 border-border bg-surface-raised p-(--ah-space-7) pb-(--ah-space-6) shadow-sheet"
      role="dialog"
      aria-modal="true"
      aria-labelledby="install-sheet-title"
      tabindex="-1"
      data-testid="install-sheet-panel"
      @keydown.esc.stop.prevent="onEscape"
    >
      <template v-if="sheet.kind === 'preview'">
        <h2 id="install-sheet-title" class="text-title-3 text-text" data-testid="install-sheet-title">Install skill</h2>
        <p class="mt-(--ah-space-2) mb-(--ah-space-6) text-small text-text-muted">
          {{ sheet.plan.resourceName }} into {{ agentNameOf(sheet.agentId) }}
        </p>

        <PlanRows :rows="previewRows" class="mb-(--ah-space-5)" />

        <p
          v-if="readersSentence !== ''"
          class="mb-(--ah-space-4) text-small text-text-subtle"
          data-testid="install-readers"
        >
          {{ readersSentence }}
        </p>

        <div
          v-if="sheet.plan.conflicts.length > 0"
          class="flex flex-col gap-(--ah-space-3)"
          data-testid="install-blocked"
        >
          <p
            v-for="copy in conflictCopy"
            :key="copy"
            class="flex gap-(--ah-space-3) border border-border border-l-2 border-l-status-broken bg-surface p-(--ah-space-4) px-(--ah-space-5)"
          >
            <TriangleAlert class="mt-px size-(--ah-type-caption-size) shrink-0 text-status-broken" aria-hidden="true" />
            <span class="text-small text-text-muted">{{ copy }}</span>
          </p>
        </div>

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
          <Button v-else size="md" data-testid="install-confirm" @click="emit('install')">Install</Button>
        </footer>
      </template>

      <template v-else-if="sheet.kind === 'running'">
        <h2 id="install-sheet-title" class="text-title-3 text-text" data-testid="install-sheet-title">
          Installing {{ sheet.plan.resourceName }}
        </h2>
        <p class="mt-(--ah-space-2) mb-(--ah-space-5) text-small text-text-muted">
          into {{ agentNameOf(sheet.agentId) }} ·
          <span class="font-mono text-mono break-words">{{ displayTargetPath(sheet.plan) }}</span>
        </p>

        <ol class="flex flex-col gap-(--ah-space-4)" data-testid="install-sheet-running">
          <li
            v-for="(step, index) in INSTALL_STEPS"
            :key="step.state"
            class="flex items-center gap-(--ah-space-3) text-base"
            :class="index < currentStep ? 'text-text-muted' : index === currentStep ? 'text-text' : 'text-text-subtle'"
            data-testid="install-step"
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

      <template v-else-if="sheet.kind === 'committed'">
        <h2 id="install-sheet-title" class="text-title-3 text-text" data-testid="install-sheet-title">Installed</h2>
        <p class="mt-(--ah-space-2) mb-(--ah-space-6) text-small text-text-muted" data-testid="install-committed">
          {{ sheet.plan.resourceName }} is now Managed for {{ agentNameOf(sheet.agentId) }}.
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
        <h2 id="install-sheet-title" class="text-title-3 text-text" data-testid="install-sheet-title">
          The install did not finish
        </h2>
        <p class="mt-(--ah-space-2) mb-(--ah-space-5) text-small text-text-muted">
          {{ sheet.plan.resourceName }} into {{ agentNameOf(sheet.agentId) }}
        </p>

        <p
          class="flex gap-(--ah-space-3) border border-border border-l-2 border-l-status-broken bg-surface p-(--ah-space-4) px-(--ah-space-5)"
          data-testid="install-failed"
        >
          <TriangleAlert class="mt-px size-(--ah-type-caption-size) shrink-0 text-status-broken" aria-hidden="true" />
          <span class="text-small text-text-muted">
            <template v-if="sheet.backupId !== undefined">
              The write stopped at <strong class="font-medium text-text">{{ WRITE_STEP_LABELS[sheet.step] }}</strong>.
              Its backup is kept, and Reveal opens it.
            </template>
            <template v-else>
              The write stopped at <strong class="font-medium text-text">{{ WRITE_STEP_LABELS[sheet.step] }}</strong>
              before a backup was taken, so nothing was written.
            </template>
          </span>
        </p>

        <PlanRows :rows="failedRows" class="mt-(--ah-space-5)" />

        <footer class="mt-(--ah-space-6) flex justify-end gap-(--ah-space-3)">
          <Button variant="ghost" size="md" data-testid="install-close" @click="emit('close')">Close</Button>
          <Button
            v-if="sheet.backupId !== undefined"
            variant="secondary"
            size="md"
            data-testid="install-reveal-backup"
            @click="emit('reveal-backup', sheet.backupId)"
            >Reveal backup</Button
          >
        </footer>
      </template>

      <template v-else-if="sheet.kind === 'expired'">
        <h2 id="install-sheet-title" class="text-title-3 text-text" data-testid="install-sheet-title">
          This preview expired
        </h2>
        <p class="mt-(--ah-space-2) mb-(--ah-space-6) text-small text-text-muted" data-testid="install-expired">
          The plan was used already, replaced by a newer scan or another write, or ten minutes old, so nothing was
          written.
        </p>

        <PlanRows v-if="expiredRows.length > 0" :rows="expiredRows" class="mb-(--ah-space-5)" />

        <p class="text-small text-text-subtle">{{ previewAgainCopy }}</p>

        <footer class="mt-(--ah-space-6) flex justify-end gap-(--ah-space-3)">
          <Button variant="ghost" size="md" data-testid="install-cancel" @click="emit('close')">Cancel</Button>
          <Button size="md" data-testid="install-preview-again" @click="emit('preview-again')">Preview again</Button>
        </footer>
      </template>

      <template v-else>
        <h2 id="install-sheet-title" class="text-title-3 text-text" data-testid="install-sheet-title">
          This skill could not be prepared
        </h2>
        <p class="mt-(--ah-space-2) mb-(--ah-space-6) text-small text-text-muted" data-testid="install-refused">
          {{ refusedCopy }}
        </p>

        <footer class="mt-(--ah-space-6) flex justify-end gap-(--ah-space-3)">
          <Button variant="ghost" size="md" data-testid="install-cancel" @click="emit('close')">Cancel</Button>
          <Button size="md" data-testid="install-preview-again" @click="emit('preview-again')">Preview again</Button>
        </footer>
      </template>
    </section>
  </div>
</template>

<script setup lang="ts">
import { Check, Info, TriangleAlert } from '@lucide/vue'
import { computed, onMounted, ref } from 'vue'

import type { AgentId } from '../../../../shared/agents'
import type { WritePlan } from '../../../../shared/write'
import type { InstallSheet } from '../../composables/useInstallFlow'
import { agentDisplayName } from '../../derive/agents'
import { formatBytes } from '../../derive/format'
import {
  CONFLICT_COPY,
  INSTALL_STEPS,
  REFUSED_COPY,
  targetStatusLabel,
  WARNING_COPY,
  WRITE_STEP_LABELS,
  stepIndex,
  type PlanRow,
} from '../../derive/write-copy'
import { useAppStateStore } from '../../stores/app-state'
import PlanRows from '../PlanRows/PlanRows.vue'
import Button from '../ui/Button/Button.vue'

/**
 * The preview sheet and its four outcomes (`skills-ux.md`, Install): the plan,
 * a blocked plan with no execute step, the journal's own steps while writing,
 * Installed, the failed step, and the expired preview. Every dismissal is
 * refused while a write is running, because the write path cannot cancel.
 */
interface Props {
  sheet: InstallSheet
}

const props = defineProps<Props>()

const emit = defineEmits<{
  close: []
  install: []
  'preview-again': []
  reveal: []
  'reveal-backup': [backupId: string]
}>()

const store = useAppStateStore()
const panel = ref<HTMLElement | null>(null)

onMounted(() => panel.value?.focus())

const agentNameOf = (agentId: AgentId): string => agentDisplayName(store.state?.adapters ?? [], agentId)

const planOf = computed<WritePlan | undefined>(() => ('plan' in props.sheet ? props.sheet.plan : undefined))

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

const agentRow = (agentId: AgentId): PlanRow => ({ label: 'Target agent', value: agentNameOf(agentId) })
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
const previewRows = computed<readonly PlanRow[]>(() => {
  const sheet = props.sheet
  if (sheet.kind !== 'preview') return []
  return [
    agentRow(sheet.agentId),
    targetRow(sheet.plan),
    ...(sheet.plan.conflicts.length > 0 ? [] : [contentsRow(sheet.plan)]),
    {
      label: 'Target status',
      value: `${targetStatusLabel(sheet.plan.targetStatus)} · as of the last scan`,
      testId: 'install-target-status',
    },
  ]
})

const committedRows = computed<readonly PlanRow[]>(() => {
  const sheet = props.sheet
  return sheet.kind === 'committed' ? [targetRow(sheet.plan), contentsRow(sheet.plan)] : []
})

const failedRows = computed<readonly PlanRow[]>(() => {
  const sheet = props.sheet
  if (sheet.kind !== 'failed') return []
  return [
    { label: 'Step', value: WRITE_STEP_LABELS[sheet.step] },
    ...(sheet.backupId === undefined ? [] : [{ label: 'Backup', value: sheet.backupId, isMono: true }]),
  ]
})

const expiredRows = computed<readonly PlanRow[]>(() => {
  const sheet = props.sheet
  if (sheet.kind !== 'expired' || sheet.plan === undefined) return []
  return [agentRow(sheet.agentId), targetRow(sheet.plan)]
})

const conflictCopy = computed(() => (planOf.value?.conflicts ?? []).map((conflict) => CONFLICT_COPY[conflict.code]))
const warningCopy = computed(() => (planOf.value?.warnings ?? []).map((warning) => WARNING_COPY[warning.code]))

/** The install preview's "other agents read this folder" sentence. */
const readersSentence = computed(() => {
  const readers = planOf.value?.otherReaders ?? []
  const names = [...new Set(readers.map((reader) => agentNameOf(reader.agentId)))]
  if (names.length === 0) return ''
  const joined = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
  const pronoun = names.length === 1 ? 'it' : 'each of them'
  return `${joined} also ${names.length === 1 ? 'reads' : 'read'} this folder, so the new skill will show up for ${pronoun}.`
})

/** The journal state the sheet is showing; the reply ends the display, not an event. */
const currentStep = computed(() => {
  const sheet = props.sheet
  if (sheet.kind !== 'running') return 0
  const progress = store.writeProgress
  if (progress === null || progress.planId !== sheet.planId) return 0
  return stepIndex(progress.state)
})

const refusedCopy = computed(() => (props.sheet.kind === 'refused' ? REFUSED_COPY[props.sheet.code] : ''))

/** A copy needs no picker, so trying it again costs nothing (`skills-ux.md`). */
const previewAgainCopy = computed(() =>
  props.sheet.from === undefined
    ? 'Previewing again asks you to choose the folder a second time.'
    : 'Previewing again copies from the same Installation.',
)

const onEscape = (): void => {
  if (props.sheet.kind === 'running') return
  emit('close')
}

const dismiss = (): void => {
  if (props.sheet.kind === 'running') return
  emit('close')
}
</script>
