<template>
  <main
    ref="page"
    class="flex min-h-0 flex-1 flex-col bg-canvas"
    tabindex="-1"
    aria-label="Backups"
    data-testid="backups"
  >
    <div class="flex w-full flex-col gap-6 px-8 pt-8 pb-12">
      <SettingsNav />
      <PageHeader title="Backups" :show-restore="false">
        <template #description>
          A backup is taken immediately before every write. Restoring one puts its files back. A backup that carries the
          skill's managed record restores it as Managed; one without that record restores the files as Detected, unless
          the backup was taken before the target existed, in which case the restore removes it. The state it replaces is
          backed up too, so a restore is reversible. Deleting a backup here is permanent.
        </template>
      </PageHeader>

      <div v-if="store.backups.kind === 'rows'" class="flex flex-col gap-1">
        <div class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <p class="text-base text-ink" data-testid="backups-count">
            {{ store.backups.rows.length }} {{ store.backups.rows.length === 1 ? 'backup' : 'backups' }}
          </p>
          <p class="text-small text-ink-subtle" data-testid="backups-retention">
            Newest first · up to {{ BACKUP_LIMIT }} prunable backups; safety exemptions apply
          </p>
        </div>
        <p class="text-small text-ink-subtle">
          Never pruned: a backup the journal still references — a write in flight or one left unresolved — and the
          newest backup of a path currently Drifted or Broken.
        </p>
      </div>

      <Notice v-if="store.backupsPruned > 0" tone="neutral" data-testid="backups-pruned">
        {{ store.backupsPruned }} {{ store.backupsPruned === 1 ? 'older backup was' : 'older backups were' }} pruned
        this session. Up to {{ BACKUP_LIMIT }} prunable backups are kept; safety exemptions can leave more.
      </Notice>

      <div v-if="store.backups.kind === 'rows'" data-testid="backups-list">
        <Card body="list">
          <div class="divide-y divide-border">
            <div v-for="row in store.backups.rows" :key="row.id">
              <FormRow data-testid="backup-row" :data-backup-id="row.id" :data-usable="row.isUsable">
                <template #label>
                  <span data-testid="backup-operation">{{
                    row.resourceName === undefined
                      ? (row.operationLabel ?? 'Unreadable backup')
                      : `${row.operationLabel ?? 'Unreadable backup'} ${row.resourceName}`
                  }}</span>
                </template>

                <template #hint>
                  <span v-if="row.isUsable" class="flex flex-wrap gap-x-4 gap-y-1">
                    <span v-if="row.agentName !== undefined" data-testid="backup-agent">{{ row.agentName }}</span>
                    <span v-if="row.createdAtLabel !== undefined" data-testid="backup-time">
                      {{ row.createdAtLabel }}
                    </span>
                    <span v-if="row.sizeLabel !== undefined" data-testid="backup-size">{{ row.sizeLabel }}</span>
                    <span v-if="row.fileCount !== undefined" data-testid="backup-files">
                      {{ row.fileCount }} {{ row.fileCount === 1 ? 'file' : 'files' }}
                    </span>
                    <span v-if="row.statusLabel !== undefined" data-testid="backup-status">
                      was {{ row.statusLabel }}
                    </span>
                  </span>
                  <span v-else class="block" data-testid="backup-unusable-note">
                    Its manifest cannot be read, so it cannot be restored. Delete removes it; Reveal opens it in Finder.
                  </span>

                  <span class="mt-1 flex flex-wrap items-center gap-x-2">
                    <StatusLabel v-if="row.isUsable" icon="check" data-testid="backup-usable"
                      >Manifest readable</StatusLabel
                    >
                    <StatusLabel v-else tone="broken" icon="warning" data-testid="backup-unusable">
                      Manifest unreadable
                    </StatusLabel>
                  </span>

                  <code
                    v-if="row.targetPath !== undefined"
                    class="mt-1 block break-words font-mono text-caption text-ink-subtle"
                    data-testid="backup-path"
                  >
                    {{ row.targetPath }}
                  </code>
                </template>

                <div v-if="confirmingId !== row.id" class="flex items-center gap-2">
                  <Button
                    v-if="row.isUsable"
                    variant="secondary"
                    size="lg"
                    :data-testid="`backup-restore-${row.id}`"
                    :aria-label="`Restore backup of ${rowName(row)}`"
                    @click="restore(row.id)"
                  >
                    Restore…
                  </Button>
                  <RevealButton
                    label="Reveal"
                    variant="ghost"
                    size="lg"
                    :data-testid="`backup-reveal-${row.id}`"
                    :aria-label="`Reveal backup of ${rowName(row)}`"
                    @click="revealBackup(row.id)"
                  />
                  <Button
                    :ref="setDeleteTrigger(row.id)"
                    variant="destructive"
                    size="lg"
                    :data-testid="`backup-delete-${row.id}`"
                    :aria-label="`Delete backup of ${rowName(row)}`"
                    @click="askDelete(row.id)"
                  >
                    Delete…
                  </Button>
                </div>
              </FormRow>

              <div
                v-if="confirmingId === row.id"
                :ref="setDeleteConfirm"
                class="pb-4"
                tabindex="-1"
                data-testid="backup-delete-confirm"
              >
                <p class="text-small text-ink-muted">
                  Delete the backup of {{ rowName(row) }} permanently? Its manifest and files go together, and this
                  cannot be undone.
                </p>
                <p
                  v-if="deleteError !== null"
                  class="mt-2 text-small text-status-broken"
                  data-testid="backup-delete-error"
                >
                  {{ DELETE_BACKUP_ERROR_COPY[deleteError] }}
                </p>
                <div class="mt-4 flex justify-end gap-3">
                  <Button
                    variant="ghost"
                    size="lg"
                    data-testid="backup-delete-cancel"
                    :aria-label="`Cancel deleting backup of ${rowName(row)}`"
                    @click="cancelDelete"
                  >
                    Cancel
                  </Button>
                  <Button
                    variant="destructive"
                    size="lg"
                    :disabled="isDeleting"
                    data-testid="backup-delete-permanent"
                    :aria-label="`Delete permanently: backup of ${rowName(row)}`"
                    @click="confirmDelete(row.id)"
                  >
                    Delete permanently
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </Card>
      </div>

      <EmptyState v-else data-testid="backups-empty">
        <template #icon>
          <Archive :size="20" :stroke-width="1.5" aria-hidden="true" />
        </template>
        <template #title>No backups yet</template>
        <template #description>
          A backup is taken immediately before every install, remove and restore, so the first write fills this list.
        </template>
      </EmptyState>
    </div>
  </main>
</template>

<script setup lang="ts">
import { Archive } from '@lucide/vue'
import { nextTick, ref } from 'vue'

import { BACKUP_LIMIT } from '../../../shared/backups'
import type { IpcErrorCode } from '../../../shared/ipc/envelope'
import RevealButton from '../components/RevealButton/RevealButton.vue'
import SettingsNav from '../components/SettingsNav/SettingsNav.vue'
import Button from '../components/ui/Button/Button.vue'
import Card from '../components/ui/Card/Card.vue'
import EmptyState from '../components/ui/EmptyState/EmptyState.vue'
import FormRow from '../components/ui/FormRow/FormRow.vue'
import Notice from '../components/ui/Notice/Notice.vue'
import PageHeader from '../components/ui/PageHeader/PageHeader.vue'
import StatusLabel from '../components/ui/StatusLabel/StatusLabel.vue'
import { useProvidedWriteFlow } from '../composables/useWriteFlow'
import { DELETE_BACKUP_ERROR_COPY, type BackupRow } from '../derive/backups'
import { useAppStateStore } from '../stores/app-state'

/**
 * `Settings → Backups`: every backup with what it was, a restore that previews
 * through the same sheet as an install, and a delete that means it
 * (`docs/product/scope.md`, workflow 6). The list is the pushed state, so a
 * deletion or the backup a write just took appears without a second read.
 */
const store = useAppStateStore()
const { previewRestore, revealBackup } = useProvidedWriteFlow()

/** One row asks for confirmation at a time: a delete is never one click from the list. */
const confirmingId = ref<string | null>(null)
const isDeleting = ref(false)
const deleteError = ref<IpcErrorCode | null>(null)
const page = ref<HTMLElement | null>(null)
const deleteConfirm = ref<HTMLElement | null>(null)
const deleteTriggers = new Map<string, HTMLElement>()

const setDeleteConfirm = (element: unknown): void => {
  deleteConfirm.value = element instanceof HTMLElement ? element : null
}

const setDeleteTrigger =
  (id: string) =>
  (element: unknown): void => {
    // `Button` forwards its ref to a component instance; the focusable node is `$el`.
    const node =
      element instanceof HTMLElement
        ? element
        : typeof element === 'object' && element !== null && '$el' in element
          ? (element.$el as unknown)
          : null
    if (node instanceof HTMLElement) deleteTriggers.set(id, node)
    else deleteTriggers.delete(id)
  }

/** The row's own facts, so its repeated actions do not all announce the same name. */
const rowName = (row: BackupRow): string =>
  row.resourceName === undefined ? 'unreadable manifest' : `${row.resourceName} (${row.operationLabel ?? 'unreadable'})`

const askDelete = (id: string): void => {
  confirmingId.value = id
  deleteError.value = null
  void nextTick(() => deleteConfirm.value?.focus())
}

const cancelDelete = (): void => {
  const id = confirmingId.value
  confirmingId.value = null
  deleteError.value = null
  // The action row is re-created when the confirmation closes, so read the
  // trigger's new node after the patch rather than holding the old one.
  void nextTick(() => {
    if (id !== null) deleteTriggers.get(id)?.focus()
  })
}

const confirmDelete = async (id: string): Promise<void> => {
  if (isDeleting.value) return
  isDeleting.value = true
  const reply = await store.deleteBackup(id)
  isDeleting.value = false

  if (!reply.ok) {
    deleteError.value = reply.error.code
    return
  }
  confirmingId.value = null
  void nextTick(() => page.value?.focus())
}

const restore = (id: string): void => {
  void previewRestore(id)
}
</script>
