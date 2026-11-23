<template>
  <main class="flex min-h-screen flex-col bg-canvas" data-testid="backups">
    <header
      class="flex h-(--ah-size-toolbar) shrink-0 items-center gap-(--ah-space-5) border-b border-border px-(--ah-space-6)"
    >
      <h1 class="text-title-3 text-text">Backups</h1>
      <span v-if="store.backups.kind === 'rows'" class="text-small text-text-subtle" data-testid="backups-count">
        {{ store.backups.rows.length }} {{ store.backups.rows.length === 1 ? 'backup' : 'backups' }}
      </span>
      <span class="flex-1" />
      <p class="text-small text-text-subtle" data-testid="backups-retention">
        Newest first · the newest {{ BACKUP_LIMIT }} are kept
      </p>
      <RouterLink
        to="/dashboard"
        class="text-base-medium text-accent-strong hover:underline"
        data-testid="backups-dashboard-link"
      >
        Dashboard
      </RouterLink>
    </header>

    <div class="mx-auto flex w-full max-w-4xl flex-col gap-(--ah-space-6) px-(--ah-space-9) py-(--ah-space-9)">
      <p class="max-w-3xl text-body text-text-muted" data-testid="backups-note">
        A backup is taken immediately before every write. Restoring one puts its files back and returns the Installation
        to Managed; the state it replaces is backed up too, so a restore is reversible. Deleting a backup here is
        permanent.
      </p>

      <p
        v-if="store.backupsPruned > 0"
        class="border border-border bg-surface px-(--ah-space-5) py-(--ah-space-4) text-small text-text-muted"
        data-testid="backups-pruned"
      >
        {{ store.backupsPruned }} older {{ store.backupsPruned === 1 ? 'backup was' : 'backups were' }} pruned this
        session to keep the newest {{ BACKUP_LIMIT }}.
      </p>

      <div v-if="store.backups.kind === 'rows'" class="flex flex-col gap-(--ah-space-4)" data-testid="backups-list">
        <article
          v-for="row in store.backups.rows"
          :key="row.id"
          class="rounded-lg border border-border bg-surface"
          :class="row.isUsable ? '' : 'border-l-status-broken'"
          data-testid="backup-row"
          :data-backup-id="row.id"
          :data-usable="row.isUsable"
        >
          <div class="flex items-start gap-(--ah-space-5) px-(--ah-space-6) py-(--ah-space-5)">
            <div class="flex min-w-0 flex-1 flex-col gap-(--ah-space-2)">
              <div class="flex flex-wrap items-baseline gap-(--ah-space-3)">
                <h2 class="text-base-medium text-text" data-testid="backup-operation">
                  {{ row.operationLabel ?? 'Unreadable backup' }}
                </h2>
                <span v-if="row.resourceName !== undefined" class="truncate text-base-medium text-text">
                  {{ row.resourceName }}
                </span>
                <span
                  v-if="row.isUsable"
                  class="rounded-pill border border-border px-(--ah-space-3) py-(--ah-space-1) text-caption text-text-subtle"
                  data-testid="backup-usable"
                >
                  Restorable
                </span>
                <span
                  v-if="!row.isUsable"
                  class="rounded-pill border border-border px-(--ah-space-3) py-(--ah-space-1) text-caption text-status-broken"
                  data-testid="backup-unusable"
                >
                  Unusable
                </span>
              </div>

              <p v-if="row.isUsable" class="flex flex-wrap gap-(--ah-space-4) text-small text-text-subtle">
                <span data-testid="backup-agent">{{ row.agentName }}</span>
                <span data-testid="backup-time">{{ row.createdAtLabel }}</span>
                <span data-testid="backup-size">{{ row.sizeLabel }}</span>
                <span v-if="row.fileCount !== undefined" data-testid="backup-files">
                  {{ row.fileCount }} {{ row.fileCount === 1 ? 'file' : 'files' }}
                </span>
                <span v-if="row.statusLabel !== undefined" data-testid="backup-status">was {{ row.statusLabel }}</span>
              </p>
              <p v-else class="text-small text-text-muted" data-testid="backup-unusable-note">
                Its manifest cannot be read, so it cannot be restored. Delete removes it; Reveal opens it in Finder.
              </p>

              <p
                v-if="row.targetPath !== undefined"
                class="font-mono text-mono break-words text-text-subtle"
                data-testid="backup-path"
              >
                {{ row.targetPath }}
              </p>
            </div>

            <div v-if="confirmingId !== row.id" class="flex shrink-0 items-center gap-(--ah-space-2)">
              <Button v-if="row.isUsable" size="sm" :data-testid="`backup-restore-${row.id}`" @click="restore(row.id)"
                >Restore…</Button
              >
              <Button variant="ghost" size="sm" :data-testid="`backup-reveal-${row.id}`" @click="reveal(row.id)"
                >Reveal</Button
              >
              <Button
                variant="ghost"
                size="sm"
                class="text-status-broken"
                :data-testid="`backup-delete-${row.id}`"
                @click="askDelete(row.id)"
                >Delete…</Button
              >
            </div>
          </div>

          <div
            v-if="confirmingId === row.id"
            class="border-t border-border px-(--ah-space-6) py-(--ah-space-4)"
            data-testid="backup-delete-confirm"
          >
            <p class="text-small text-text-muted">
              Delete this backup permanently? Its manifest and files go together, and this cannot be undone.
            </p>
            <p
              v-if="deleteError !== null"
              class="mt-(--ah-space-2) text-small text-status-broken"
              data-testid="backup-delete-error"
            >
              {{ DELETE_BACKUP_ERROR_COPY[deleteError] }}
            </p>
            <div class="mt-(--ah-space-4) flex justify-end gap-(--ah-space-3)">
              <Button variant="ghost" size="sm" data-testid="backup-delete-cancel" @click="cancelDelete">Cancel</Button>
              <Button
                variant="destructive"
                size="sm"
                :disabled="isDeleting"
                data-testid="backup-delete-permanent"
                @click="confirmDelete(row.id)"
                >Delete permanently</Button
              >
            </div>
          </div>
        </article>
      </div>

      <div
        v-else
        class="flex flex-col items-start gap-(--ah-space-3) rounded-lg border border-border bg-surface p-(--ah-space-7)"
        data-testid="backups-empty"
      >
        <h2 class="text-title-3 text-text">No backups yet</h2>
        <p class="max-w-3xl text-body text-text-muted">
          One is taken immediately before every install, remove and restore, so the first write fills this list.
        </p>
      </div>
    </div>

    <WriteSheet
      v-if="sheet !== null"
      :sheet="sheet"
      @close="close"
      @execute="execute"
      @preview-again="previewAgain"
      @reveal="revealPreview"
      @reveal-backup="reveal"
    />
  </main>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { RouterLink } from 'vue-router'

import { BACKUP_LIMIT } from '../../../shared/backups'
import type { IpcErrorCode } from '../../../shared/ipc/envelope'
import { revealInFinder } from '../bridge/client'
import Button from '../components/ui/Button/Button.vue'
import WriteSheet from '../components/WriteSheet/WriteSheet.vue'
import { provideWriteFlow } from '../composables/useWriteFlow'
import { DELETE_BACKUP_ERROR_COPY } from '../derive/backups'
import { useAppStateStore } from '../stores/app-state'

/**
 * `Settings → Backups`: every backup with what it was, a restore that previews
 * through the same sheet as an install, and a delete that means it
 * (`docs/product/scope.md`, workflow 6). The list is the pushed state, so a
 * deletion or the backup a write just took appears without a second read.
 */
const store = useAppStateStore()
const { sheet, previewRestore, execute, previewAgain, close } = provideWriteFlow()

/** One row asks for confirmation at a time: a delete is never one click from the list. */
const confirmingId = ref<string | null>(null)
const isDeleting = ref(false)
const deleteError = ref<IpcErrorCode | null>(null)

const askDelete = (id: string): void => {
  confirmingId.value = id
  deleteError.value = null
}

const cancelDelete = (): void => {
  confirmingId.value = null
  deleteError.value = null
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
}

const restore = (id: string): void => {
  void previewRestore(id)
}

const reveal = (id: string): void => {
  void revealInFinder({ kind: 'backup', backupId: id })
}

/** A blocked restore's only action is Reveal, and the backup is what it names. */
const revealPreview = (): void => {
  const current = sheet.value
  if (current === null) return
  const backupId =
    current.request.operation === 'restore'
      ? current.request.backupId
      : 'plan' in current
        ? current.plan?.backupId
        : undefined
  if (backupId !== undefined) reveal(backupId)
}
</script>
