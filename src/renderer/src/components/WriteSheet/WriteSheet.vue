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
      class="absolute top-0 left-1/2 z-10 flex max-h-4/5 w-sheet -translate-x-1/2 flex-col overflow-y-auto rounded-b-sheet border border-t-0 border-border bg-surface-raised p-5 pb-4 shadow-sheet"
      role="dialog"
      aria-modal="true"
      aria-labelledby="write-sheet-title"
      tabindex="-1"
      data-testid="write-sheet-panel"
      @keydown.esc.stop.prevent="onEscape"
      @keydown="trapTab"
    >
      <template v-if="sheet.kind === 'preview' && sheet.request.operation === 'remove'">
        <h2 id="write-sheet-title" class="text-title-3 text-ink" data-testid="write-sheet-title">Remove skill</h2>
        <p class="mt-1 mb-3 text-small text-ink-muted">{{ sheet.plan.resourceName }} from {{ agentName }}</p>

        <PlanConflicts
          v-if="sheet.plan.conflicts.length > 0"
          :conflicts="sheet.plan.conflicts"
          test-id="remove-blocked"
        />

        <template v-else>
          <PlanRows :rows="removeRows" class="mb-4" />

          <p class="mb-3 text-small text-ink-muted" data-testid="remove-created-by">
            <template v-if="sheet.plan.origin !== undefined">
              Created by Harnspace, from
              <span class="font-mono text-mono">{{ sheet.plan.origin.path }}</span>.
            </template>
            <template v-else>Created by another tool or a person — not Harnspace.</template>
          </p>

          <p
            v-if="removeReadersSentence !== ''"
            class="mb-3 flex gap-2 border border-border border-l-2 border-l-status-drifted bg-surface p-2 px-3"
            data-testid="remove-readers"
          >
            <TriangleAlert
              :size="14"
              :stroke-width="1.5"
              class="mt-px shrink-0 text-status-drifted"
              aria-hidden="true"
            />
            <span class="text-small text-ink-muted">{{ removeReadersSentence }}</span>
          </p>

          <div
            class="max-h-1/2 overflow-y-auto border border-border bg-surface"
            data-testid="remove-paths"
            role="group"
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
            <p
              v-if="hiddenRemovePaths > 0"
              class="px-3 py-1.5 text-small text-ink-subtle"
              data-testid="remove-paths-more"
            >
              and {{ hiddenRemovePaths }} more
            </p>
          </div>

          <p class="mt-3 text-small text-ink-subtle">A backup of these paths is taken before anything is deleted.</p>
        </template>

        <footer class="mt-4 flex justify-end gap-2">
          <Button variant="ghost" size="md" data-testid="remove-cancel" @click="emit('close')">Cancel</Button>
          <RevealButton
            v-if="sheet.plan.conflicts.length > 0"
            label="Reveal in Finder"
            variant="secondary"
            size="md"
            data-testid="remove-reveal"
            @click="emit('reveal')"
          />
          <Button v-else variant="destructive" size="md" data-testid="remove-confirm" @click="emit('execute')">{{
            availableReaderAgentNames.length > 0 ? 'Remove anyway' : 'Remove'
          }}</Button>
        </footer>
      </template>

      <template v-else-if="sheet.kind === 'preview' && sheet.request.operation === 'restore'">
        <h2 id="write-sheet-title" class="text-title-3 text-ink" data-testid="write-sheet-title">Restore backup</h2>
        <p class="mt-1 mb-3 text-small text-ink-muted">{{ sheet.plan.resourceName }} for {{ agentName }}</p>

        <PlanConflicts
          v-if="sheet.plan.conflicts.length > 0"
          :conflicts="sheet.plan.conflicts"
          test-id="restore-blocked"
        />

        <template v-else>
          <PlanRows :rows="restoreRows" class="mb-4" />

          <p
            v-if="restoreDetail !== undefined && !restoreDetail.writesTarget"
            class="mb-3 border border-border border-l-2 border-l-status-drifted bg-surface p-2 px-3 text-small text-ink-muted"
            data-testid="restore-absent-target"
          >
            This backup was taken before anything existed at the target, so restoring it removes what is there now. The
            current state is backed up first.
          </p>

          <div
            v-for="category in restoreCategories"
            :key="category.key"
            class="mb-3 border border-border border-l-2 bg-surface p-2 px-3"
            :class="category.attention ? 'border-l-status-drifted' : 'border-l-border-strong'"
            :data-testid="`restore-${category.key}-block`"
          >
            <p class="text-small text-ink-muted">
              <span class="ds-tabular" :data-testid="`restore-${category.key}-count`">
                {{ category.count }} {{ category.count === 1 ? 'path' : 'paths' }}
              </span>
              {{ category.label }}
            </p>
            <div class="mt-2 max-h-1/2 overflow-y-auto font-mono text-mono text-ink-subtle">
              <p v-for="path in category.shown" :key="path" :data-testid="`restore-${category.key}-path`">
                {{ path }}
              </p>
              <p v-if="category.hidden > 0" class="text-small" :data-testid="`restore-${category.key}-more`">
                and {{ category.hidden }} more
              </p>
            </div>
          </div>

          <p
            v-for="copy in warningCopy"
            :key="copy"
            class="mb-2 flex gap-2 border border-border border-l-2 border-l-border-strong bg-surface p-2 px-3"
          >
            <Info :size="14" :stroke-width="1.5" class="mt-px shrink-0 text-ink-subtle" aria-hidden="true" />
            <span class="text-small text-ink-muted">{{ copy }}</span>
          </p>

          <p v-if="restoreReadersSentence !== ''" class="mb-3 text-small text-ink-subtle" data-testid="restore-readers">
            {{ restoreReadersSentence }}
          </p>

          <p class="text-small text-ink-subtle">
            The current state is backed up before the restore, so the restore itself is reversible.
          </p>
        </template>

        <footer class="mt-4 flex justify-end gap-2">
          <Button variant="ghost" size="md" data-testid="restore-cancel" @click="emit('close')">Cancel</Button>
          <RevealButton
            v-if="sheet.plan.conflicts.length > 0"
            label="Reveal in Finder"
            variant="secondary"
            size="md"
            data-testid="restore-reveal"
            @click="emit('reveal')"
          />
          <Button v-else size="md" data-testid="restore-confirm" @click="emit('execute')">Restore</Button>
        </footer>
      </template>

      <template v-else-if="sheet.kind === 'preview' && sheet.request.operation === 'install'">
        <h2 id="write-sheet-title" class="text-title-3 text-ink" data-testid="write-sheet-title">Install skill</h2>
        <p class="mt-1 mb-3 text-small text-ink-muted">{{ sheet.plan.resourceName }} into {{ agentName }}</p>

        <PlanRows :rows="installPreviewRows" class="mb-4" />

        <p v-if="readersSentence !== ''" class="mb-3 text-small text-ink-subtle" data-testid="install-readers">
          {{ readersSentence }}
        </p>

        <PlanConflicts
          v-if="sheet.plan.conflicts.length > 0"
          :conflicts="sheet.plan.conflicts"
          test-id="install-blocked"
        />

        <div v-if="sheet.plan.warnings.length > 0" class="mt-3 flex flex-col gap-2">
          <p
            v-for="copy in warningCopy"
            :key="copy"
            class="flex gap-2 border border-border border-l-2 border-l-border-strong bg-surface p-2 px-3"
          >
            <Info :size="14" :stroke-width="1.5" class="mt-px shrink-0 text-ink-subtle" aria-hidden="true" />
            <span class="text-small text-ink-muted">{{ copy }}</span>
          </p>
        </div>

        <footer class="mt-4 flex justify-end gap-2">
          <Button variant="ghost" size="md" data-testid="install-cancel" @click="emit('close')">Cancel</Button>
          <RevealButton
            v-if="sheet.plan.conflicts.length > 0"
            label="Reveal in Finder"
            variant="secondary"
            size="md"
            data-testid="install-reveal"
            @click="emit('reveal')"
          />
          <Button v-else size="md" data-testid="install-confirm" @click="emit('execute')">Install</Button>
        </footer>
      </template>

      <template v-else-if="sheet.kind === 'running'">
        <h2 id="write-sheet-title" class="text-title-3 text-ink" data-testid="write-sheet-title">
          {{ runningTitle }}
        </h2>
        <p class="mt-1 mb-4 text-small text-ink-muted">
          {{ isRemove ? 'from' : isRestore ? 'for' : 'into' }} {{ agentName }} ·
          <span class="font-mono text-mono break-words">{{ displayTargetPath(sheet.plan) }}</span>
        </p>

        <ol class="flex flex-col gap-3" data-testid="write-sheet-running">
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
                <ProgressBar />
              </span>
            </span>
            <span>{{ step.label }}</span>
          </li>
        </ol>

        <p class="mt-4 text-small text-ink-subtle">
          A write cannot be cancelled once it starts. It finishes in a few seconds.
        </p>
      </template>

      <template v-else-if="sheet.kind === 'committed' && isRestore">
        <h2 id="write-sheet-title" class="text-title-3 text-ink" data-testid="write-sheet-title">
          {{ restoreCommittedTitle }}
        </h2>
        <p class="mt-1 mb-3 text-small text-ink-muted" data-testid="restore-committed">
          {{ restoreCommittedSentence }}
        </p>

        <WriteVerification :plan="sheet.plan" class="mb-3" />

        <CommittedScanNotice :refresh="refresh" @rescan="emit('rescan')" />

        <PlanRows :rows="committedRows" class="mb-4" />

        <p
          v-if="restoreReadersSentence !== ''"
          class="mb-3 text-small text-ink-subtle"
          data-testid="restore-committed-readers"
        >
          {{ restoreReadersSentence }}
        </p>
        <p class="text-small text-ink-subtle">
          The backup taken before the restore is in Settings → Backups, so the restore itself is reversible.
        </p>
        <p v-if="prunedNote !== ''" class="mt-1 text-small text-ink-subtle" data-testid="restore-pruned">
          {{ prunedNote }}
        </p>

        <footer class="mt-4 flex justify-end">
          <Button variant="secondary" size="md" data-testid="restore-done" @click="emit('close')">Done</Button>
        </footer>
      </template>

      <template v-else-if="sheet.kind === 'committed' && isRemove">
        <h2 id="write-sheet-title" class="text-title-3 text-ink" data-testid="write-sheet-title">Removed</h2>
        <p class="mt-1 mb-3 text-small text-ink-muted" data-testid="remove-committed">
          {{ sheet.plan.resourceName }} is no longer installed for {{ agentName }}.
        </p>

        <WriteVerification :plan="sheet.plan" class="mb-3" />

        <CommittedScanNotice :refresh="refresh" @rescan="emit('rescan')" />

        <PlanRows :rows="removedRows" class="mb-4" />

        <p class="text-small text-ink-subtle">The backup taken before the removal is in Settings → Backups.</p>
        <p v-if="prunedNote !== ''" class="mt-1 text-small text-ink-subtle" data-testid="remove-pruned">
          {{ prunedNote }}
        </p>

        <footer class="mt-4 flex justify-end">
          <Button variant="secondary" size="md" data-testid="remove-done" @click="emit('close')">Done</Button>
        </footer>
      </template>

      <template v-else-if="sheet.kind === 'committed'">
        <h2 id="write-sheet-title" class="text-title-3 text-ink" data-testid="write-sheet-title">Installed</h2>
        <p class="mt-1 mb-3 text-small text-ink-muted" data-testid="install-committed">
          {{ sheet.plan.resourceName }} is now Managed for {{ agentName }}.
        </p>

        <WriteVerification :plan="sheet.plan" class="mb-3" />

        <CommittedScanNotice :refresh="refresh" @rescan="emit('rescan')" />

        <PlanRows :rows="committedRows" class="mb-4" />

        <p v-if="readersSentence !== ''" class="mb-3 text-small text-ink-subtle">
          {{ readersSentence }}
        </p>
        <p class="text-small text-ink-subtle">The list updates when the scan that follows the write lands.</p>
        <p v-if="prunedNote !== ''" class="mt-1 text-small text-ink-subtle" data-testid="install-pruned">
          {{ prunedNote }}
        </p>

        <footer class="mt-4 flex justify-end">
          <Button variant="secondary" size="md" data-testid="install-done" @click="emit('close')">Done</Button>
        </footer>
      </template>

      <template v-else-if="sheet.kind === 'failed'">
        <h2 id="write-sheet-title" class="text-title-3 text-ink" data-testid="write-sheet-title">
          {{ failedTitle }}
        </h2>
        <p class="mt-1 mb-4 text-small text-ink-muted">
          {{ sheet.plan.resourceName }} {{ isRemove ? 'from' : isRestore ? 'for' : 'into' }} {{ agentName }}
        </p>

        <p
          class="flex gap-2 border border-border border-l-2 border-l-status-broken bg-surface p-2 px-3"
          :data-testid="failedTestId"
        >
          <TriangleAlert :size="14" :stroke-width="1.5" class="mt-px shrink-0 text-status-broken" aria-hidden="true" />
          <span class="text-small text-ink-muted">
            <template v-if="sheet.backupId !== undefined">
              The write stopped at
              <strong class="font-medium text-ink">{{ stepLabel(operation, sheet.step) }}</strong>. Its backup is kept,
              and Reveal opens it.
            </template>
            <template v-else>
              The write stopped at
              <strong class="font-medium text-ink">{{ stepLabel(operation, sheet.step) }}</strong> before a backup was
              taken, so nothing was {{ nothingChangedVerb }}.
            </template>
          </span>
        </p>

        <PlanRows :rows="failedRows" class="mt-4" />

        <footer class="mt-4 flex justify-end gap-2">
          <Button variant="ghost" size="md" :data-testid="`${operation}-close`" @click="emit('close')">Close</Button>
          <RevealButton
            v-if="sheet.backupId !== undefined"
            label="Reveal backup"
            variant="secondary"
            size="md"
            :data-testid="`${operation}-reveal-backup`"
            @click="emit('reveal-backup', sheet.backupId)"
          />
        </footer>
      </template>

      <template v-else-if="sheet.kind === 'expired'">
        <h2 id="write-sheet-title" class="text-title-3 text-ink" data-testid="write-sheet-title">
          This preview expired
        </h2>
        <p class="mt-1 mb-3 text-small text-ink-muted" :data-testid="`${operation}-expired`">
          The plan was used already, replaced by a newer scan or another write, or ten minutes old, so nothing was
          {{ nothingChangedVerb }}.
        </p>

        <PlanRows v-if="expiredRows.length > 0" :rows="expiredRows" class="mb-4" />

        <p class="text-small text-ink-subtle">{{ previewAgainCopy }}</p>

        <footer class="mt-4 flex justify-end gap-2">
          <Button variant="ghost" size="md" :data-testid="`${operation}-cancel`" @click="emit('close')">Cancel</Button>
          <Button size="md" :data-testid="`${operation}-preview-again`" @click="emit('preview-again')"
            >Preview again</Button
          >
        </footer>
      </template>

      <template v-else-if="sheet.kind === 'refused'">
        <h2 id="write-sheet-title" class="text-title-3 text-ink" data-testid="write-sheet-title">
          {{ refusedTitle }}
        </h2>
        <p class="mt-1 mb-3 text-small text-ink-muted" :data-testid="`${operation}-refused`">
          {{ refusedCopy }}
        </p>

        <footer class="mt-4 flex justify-end gap-2">
          <Button variant="ghost" size="md" :data-testid="`${operation}-cancel`" @click="emit('close')">Cancel</Button>
          <Button size="md" :data-testid="`${operation}-preview-again`" @click="emit('preview-again')"
            >Preview again</Button
          >
        </footer>
      </template>
    </section>
  </div>
</template>

<script setup lang="ts">
import { Check, Info, TriangleAlert } from '@lucide/vue'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

import type { AgentId } from '../../../../shared/agents'
import { BACKUP_LIMIT } from '../../../../shared/backups'
import type { ReaderAvailability, WriteOperation, WritePlan } from '../../../../shared/write'
import type { WriteSheetState } from '../../composables/useWriteFlow'
import { agentDisplayName } from '../../derive/agents'
import { committedScanState, type CommittedScanState } from '../../derive/committed-scan'
import { formatBytes } from '../../derive/format'
import {
  PATH_LIST_CAP,
  refusalCopy,
  RESTORE_CATEGORY_LABELS,
  RESTORE_OUTCOME_TITLES,
  restoreOutcomeSentence,
  stepIndex,
  stepLabel,
  stepsFor,
  targetStatusLabel,
  WARNING_COPY,
  type PlanRow,
  type RestoreCategoryKey,
  type WriteStepLabel,
} from '../../derive/write-copy'
import { useAppStateStore } from '../../stores/app-state'
import CommittedScanNotice from '../CommittedScanNotice/CommittedScanNotice.vue'
import PlanConflicts from '../PlanConflicts/PlanConflicts.vue'
import PlanRows from '../PlanRows/PlanRows.vue'
import RevealButton from '../RevealButton/RevealButton.vue'
import WriteVerification from '../WriteVerification/WriteVerification.vue'
import Button from '../ui/Button/Button.vue'
import ProgressBar from '../ui/ProgressBar/ProgressBar.vue'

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
  rescan: []
}>()

const store = useAppStateStore()
const panel = ref<HTMLElement | null>(null)

/** The control that opened the sheet; focus belongs there again when it closes. */
const invoker = document.activeElement instanceof HTMLElement ? document.activeElement : null

const focusableInPanel = (): HTMLElement[] => {
  const root = panel.value
  if (root === null) return []
  return [
    ...root.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    ),
  ]
}

/** A modal keeps Tab inside; the sheet is the whole document while it is open. */
const trapTab = (event: KeyboardEvent): void => {
  if (event.key !== 'Tab' || panel.value === null) return

  const items = focusableInPanel()
  const first = items[0]
  const last = items[items.length - 1]
  if (first === undefined || last === undefined) {
    event.preventDefault()
    panel.value.focus()
    return
  }

  const active = document.activeElement
  if (event.shiftKey && (active === first || active === panel.value)) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && active === last) {
    event.preventDefault()
    first.focus()
  }
}

/** Cancel is the default on a remove, so Enter never deletes anything. */
onMounted(() => {
  if (props.sheet.kind === 'preview' && props.sheet.request.operation === 'remove') {
    panel.value?.querySelector<HTMLElement>('[data-testid="remove-cancel"]')?.focus()
    return
  }
  panel.value?.focus()
})

onBeforeUnmount(() => {
  if (invoker?.isConnected === true) invoker.focus()
})

const operation = computed<WriteOperation>(() => props.sheet.request.operation)
const isRemove = computed(() => operation.value === 'remove')
const isRestore = computed(() => operation.value === 'restore')

const planOf = computed<WritePlan | undefined>(() => ('plan' in props.sheet ? props.sheet.plan : undefined))

/** The follow-up scan's verdict on this committed write, shared with the close predicate. */
const refresh = computed<CommittedScanState>(() => {
  const sheet = props.sheet
  return sheet.kind === 'committed'
    ? committedScanState(sheet.plan, sheet.scanGeneration, store.state)
    : { kind: 'pending' }
})

const agentId = computed<AgentId | undefined>(() => {
  const plan = planOf.value
  if (plan !== undefined) return plan.agentId
  const request = props.sheet.request
  if (request.operation === 'install') return request.agentId
  if (request.operation === 'remove') return request.installation.agentId
  return undefined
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
  if (sheet.kind !== 'preview' || sheet.request.operation !== 'install') return []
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

const shownRemovePaths = computed(() => removePaths.value.slice(0, PATH_LIST_CAP))
const hiddenRemovePaths = computed(() => Math.max(removePaths.value.length - PATH_LIST_CAP, 0))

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

const restoreDetail = computed(() => planOf.value?.restore)

interface RestoreCategory {
  readonly key: RestoreCategoryKey
  readonly label: string
  readonly count: number
  readonly shown: readonly string[]
  readonly hidden: number
  readonly attention: boolean
}

/**
 * Every category the whole-tree swap touches, complete rather than only the
 * difference: an unchanged tree is still rewritten, so a healthy restore names
 * its paths too. Each list is capped, and its count is the true one.
 */
const restoreCategories = computed<readonly RestoreCategory[]>(() => {
  const detail = restoreDetail.value
  const plan = planOf.value
  if (detail === undefined || plan === undefined) return []

  const target = displayTargetPath(plan)
  const displayPath = (path: string): string => (path === '' ? target : path)
  const categories: readonly { readonly key: RestoreCategoryKey; readonly paths: readonly string[] }[] = [
    { key: 'create', paths: detail.createdPaths },
    { key: 'replace', paths: detail.replacedPaths },
    { key: 'delete', paths: detail.deletedPaths },
    { key: 'unchanged', paths: detail.unchangedPaths },
  ]

  return categories
    .filter((category) => category.paths.length > 0)
    .map((category) => ({
      key: category.key,
      label: RESTORE_CATEGORY_LABELS[category.key](category.paths.length),
      count: category.paths.length,
      shown: category.paths.slice(0, PATH_LIST_CAP).map(displayPath),
      hidden: Math.max(category.paths.length - PATH_LIST_CAP, 0),
      attention: category.key !== 'unchanged',
    }))
})

/** The outcome the executed plan recorded, not a fixed success line. */
const restoreCommittedOutcome = computed(() => restoreDetail.value?.outcome)

const restoreCommittedTitle = computed(() =>
  restoreCommittedOutcome.value === undefined ? 'Restored' : RESTORE_OUTCOME_TITLES[restoreCommittedOutcome.value],
)

const restoreCommittedSentence = computed(() => {
  const plan = planOf.value
  const outcome = restoreCommittedOutcome.value
  if (plan === undefined || outcome === undefined) return ''
  return restoreOutcomeSentence(outcome, plan.resourceName, agentName.value)
})

const restoreRows = computed<readonly PlanRow[]>(() => {
  const plan = planOf.value
  if (plan === undefined) return []
  return [
    { label: 'Target', value: displayTargetPath(plan), isMono: true, testId: 'restore-target-path' },
    contentsRow(plan),
    {
      label: 'Target status',
      value: `${targetStatusLabel(plan.targetStatus)} · as of the last scan`,
      testId: 'restore-target-status',
    },
  ]
})

/** Retention's count is shown where the write's outcome is shown (`write-path.md`). */
const prunedNote = computed(() => {
  const sheet = props.sheet
  if (sheet.kind !== 'committed' || sheet.pruned === 0) return ''
  return `${sheet.pruned} older ${sheet.pruned === 1 ? 'backup was' : 'backups were'} pruned to keep the newest ${BACKUP_LIMIT}.`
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

/**
 * A restore's recreated and drifted paths are drawn path by path, so their
 * warnings are not also printed as two vague sentences.
 */
const warningCopy = computed(() =>
  (planOf.value?.warnings ?? [])
    .filter(
      (warning) =>
        warning.code !== 'restore-recreates-path' &&
        warning.code !== 'restore-file-drifted' &&
        warning.code !== 'restore-deletes-path',
    )
    .map((warning) => WARNING_COPY[warning.code]),
)

const joinNames = (names: readonly string[]): string =>
  names.length === 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`

/** The agents that read the same folder, once each, in the plan's order. */
const readerAgentNames = (availability: ReaderAvailability): string[] => [
  ...new Set(
    (planOf.value?.otherReaders ?? [])
      .filter((reader) => reader.availability === availability)
      .map((reader) => agentDisplayName(store.state?.adapters ?? [], reader.agentId)),
  ),
]

const availableReaderAgentNames = computed(() => readerAgentNames('available'))
const potentialReaderAgentNames = computed(() => readerAgentNames('potential'))

/** A potential reader has no agent directory yet, so it reads nothing today. */
const potentialReaderClause = (names: readonly string[], outcome: string): string => {
  if (names.length === 0) return ''
  const pronoun = names.length === 1 ? 'it' : 'them'
  const setup = names.length === 1 ? 'it is set up' : 'they are set up'
  return `${joinNames(names)} would read this folder once ${setup}, so ${outcome} for ${pronoun} then.`
}

/** "Other agents read this folder", for an install or a restore. */
const readerSentence = (outcome: string): string => {
  const available = availableReaderAgentNames.value
  const potential = potentialReaderAgentNames.value
  const parts: string[] = []
  if (available.length > 0) {
    const pronoun = available.length === 1 ? 'it' : 'each of them'
    parts.push(
      `${joinNames(available)} also ${available.length === 1 ? 'reads' : 'read'} this folder, so ${outcome} for ${pronoun}.`,
    )
  }
  const potentialClause = potentialReaderClause(potential, outcome)
  if (potentialClause !== '') parts.push(potentialClause)
  return parts.join(' ')
}

/** The install preview's "other agents read this folder" sentence. */
const readersSentence = computed(() => readerSentence('the new skill will show up'))

/**
 * The warning for an operation that deletes a folder other agents read: a
 * remove, or a restore of a backup taken before the target existed. It is a
 * warning, not a conflict: deleting a shared copy is the user's call, and
 * hiding the fact would make it a surprise. A potential reader is named too,
 * but it does not turn the confirm into "Remove anyway": nothing is installed
 * for that agent yet.
 */
const deletionReadersSentence = (verb: string): string => {
  const available = availableReaderAgentNames.value
  const potential = potentialReaderAgentNames.value
  const parts: string[] = []
  if (available.length > 0) {
    parts.push(
      `${joinNames(available)} also ${available.length === 1 ? 'reads' : 'read'} this folder. ${verb} deletes the files ${available.length === 1 ? 'it loads' : 'they load'} as well, and Harnspace cannot remove a copy for one agent and keep it for another.`,
    )
  }
  if (potential.length > 0) {
    const pronoun = potential.length === 1 ? 'it' : 'them'
    const setup = potential.length === 1 ? 'it is set up' : 'they are set up'
    parts.push(
      `${joinNames(potential)} would read this folder once ${setup}, but nothing is installed for ${pronoun} now.`,
    )
  }
  return parts.join(' ')
}

const removeReadersSentence = computed(() => deletionReadersSentence('Removing it'))

/** The readers fact on a restore: a write-back, or the undo of a create. */
const restoreReadersSentence = computed(() =>
  planOf.value?.restore?.writesTarget === false
    ? deletionReadersSentence('Restoring this backup')
    : readerSentence('the restored skill will show up'),
)

const steps = computed<readonly WriteStepLabel[]>(() => stepsFor(operation.value))

/** The journal state the sheet is showing; the reply ends the display, not an event. */
const currentStep = computed(() => {
  const sheet = props.sheet
  if (sheet.kind !== 'running') return 0
  const progress = store.writeProgress
  if (progress === null || progress.planId !== sheet.planId) return 0
  return stepIndex(steps.value, progress.state)
})

const RUNNING_TITLES: Readonly<Record<WriteOperation, string>> = {
  install: 'Installing',
  remove: 'Removing',
  restore: 'Restoring',
}

const FAILED_TITLES: Readonly<Record<WriteOperation, string>> = {
  install: 'The install did not finish',
  remove: 'The remove did not finish',
  restore: 'The restore did not finish',
}

const REFUSED_TITLES: Readonly<Record<WriteOperation, string>> = {
  install: 'This skill could not be prepared',
  remove: 'This Installation could not be prepared',
  restore: 'This backup could not be prepared',
}

/** What a failure before the backup leaves unchanged, in the operation's own word. */
const NOTHING_CHANGED_VERBS: Readonly<Record<WriteOperation, string>> = {
  install: 'written',
  remove: 'deleted',
  restore: 'restored',
}

const nothingChangedVerb = computed(() => NOTHING_CHANGED_VERBS[operation.value])

const runningTitle = computed(
  () => `${RUNNING_TITLES[operation.value]} ${props.sheet.kind === 'running' ? props.sheet.plan.resourceName : ''}`,
)

const failedTitle = computed(() => FAILED_TITLES[operation.value])

const failedTestId = computed(() => `${operation.value}-failed`)

const refusedTitle = computed(() => REFUSED_TITLES[operation.value])

const refusedCopy = computed(() =>
  props.sheet.kind === 'refused' ? refusalCopy(operation.value, props.sheet.code) : '',
)

/** A remove and a restore ask nothing again; a path install asks for the folder again. */
const previewAgainCopy = computed(() => {
  if (isRemove.value) return 'Previewing again reads the same Installation again.'
  if (isRestore.value) return 'Previewing again verifies the same backup and plans against the same target.'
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
