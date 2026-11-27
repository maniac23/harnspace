<template>
  <section
    class="flex flex-col gap-3 border-t border-border pt-7"
    aria-labelledby="settings-backups-heading"
    data-testid="settings-backups-section"
  >
    <div class="flex flex-col gap-1">
      <h2 id="settings-backups-heading" class="text-title-2 text-ink">Backups</h2>
      <p class="text-body text-ink-muted">
        A backup is taken immediately before every write. Restoring one puts its files back, or removes the target when
        the backup recorded that nothing was there; the state it replaces is backed up too, so a restore is reversible.
        Deleting a backup here is permanent.
      </p>
    </div>

    <div v-if="backupCount > 0" class="flex flex-col gap-1" data-testid="settings-backups-summary">
      <div class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <p class="text-base text-ink">{{ backupCountLabel }}</p>
        <p class="text-small text-ink-subtle">
          Newest first · up to {{ BACKUP_LIMIT }} prunable backups; safety exemptions apply
        </p>
      </div>
      <p class="text-small text-ink-subtle">
        Never pruned: a backup the journal still references — a write in flight or one left unresolved — and the newest
        backup of a path currently Drifted or Broken.
      </p>
    </div>

    <Notice v-if="store.facts.backupsPruned !== undefined" tone="neutral" data-testid="settings-backups-pruned">
      {{ prunedCopy }}
    </Notice>

    <Notice
      v-if="store.facts.restoreFailure !== undefined"
      tone="broken"
      data-testid="settings-restore-failure"
    >
      <span class="font-medium text-ink">The restore did not finish.</span>
      {{ ' ' }}
      <code class="font-mono text-mono text-ink-muted">{{ store.facts.restoreFailure.resourceName }}</code>
      {{ ' ' }}stopped at writing{{ ' ' }}
      <code class="font-mono text-mono text-ink-muted">{{ store.facts.restoreFailure.stepPath }}</code>.
      The backup and the installation are unchanged, and the installation is still Broken.
      <template #action>
        <Button variant="secondary" size="lg" :title="REVEAL_BACKUP_TITLE">Reveal backup</Button>
      </template>
    </Notice>

    <Card v-if="backupCount > 0">
      <div class="divide-y divide-border">
        <FormRow
          v-for="row in store.facts.backupRows"
          :key="row.id"
          :label="row.usable ? `${row.operationLabel} ${row.resourceName}` : 'Unreadable backup'"
          data-testid="settings-backup-row"
          :data-backup-id="row.id"
          :data-usable="String(row.usable)"
        >
          <template #hint>
            <template v-if="row.usable">
              <span class="block">
                {{ row.agentName }} · {{ row.createdAtLabel }} · {{ row.sizeLabel }} · {{ row.fileCount }} files · was
                {{ row.statusLabel }}
              </span>
              <span class="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <StatusLabel icon="check">Manifest readable</StatusLabel>
                <span class="font-mono text-caption text-ink-subtle">{{ row.targetPath }}</span>
              </span>
            </template>
            <template v-else>
              <span class="block">
                Its manifest cannot be read, so it cannot be restored. Delete removes it; Reveal opens it in Finder.
              </span>
              <span class="mt-1 block">
                <StatusLabel tone="broken" icon="warning">Manifest unreadable</StatusLabel>
              </span>
            </template>
          </template>

          <div class="flex items-center gap-2">
            <template v-if="row.usable">
              <Button
                variant="secondary"
                size="lg"
                :title="RESTORE_BACKUP_TITLE"
                data-testid="settings-restore-backup"
              >
                Restore
              </Button>
              <Button variant="ghost" size="lg" :title="REVEAL_BACKUP_TITLE" data-testid="settings-reveal-backup">
                Reveal
              </Button>
              <Button
                variant="destructive"
                size="lg"
                :title="DELETE_BACKUP_TITLE"
                data-testid="settings-delete-backup"
              >
                Delete
              </Button>
            </template>
            <template v-else>
              <Button variant="ghost" size="lg" :title="REVEAL_BACKUP_TITLE" data-testid="settings-reveal-backup">
                Reveal
              </Button>
              <Button
                variant="destructive"
                size="lg"
                :title="DELETE_BACKUP_TITLE"
                data-testid="settings-delete-backup"
              >
                Delete
              </Button>
            </template>
          </div>
        </FormRow>
      </div>
    </Card>

    <EmptyState v-else data-testid="settings-backups-empty">
      <template #icon>
        <Archive :size="20" :stroke-width="1.5" aria-hidden="true" />
      </template>
      <template #title>No backups yet</template>
      <template #description>
        A backup is taken immediately before every install, remove and restore, so the first write fills this list.
      </template>
    </EmptyState>
  </section>
</template>

<script setup lang="ts">
import { Archive } from '@lucide/vue'
import { computed } from 'vue'

import Button from '@/components/ui/Button/Button.vue'
import Card from '@/components/ui/Card/Card.vue'
import EmptyState from '@/components/ui/EmptyState/EmptyState.vue'
import FormRow from '@/components/ui/FormRow/FormRow.vue'
import Notice from '@/components/ui/Notice/Notice.vue'
import StatusLabel from '@/components/ui/StatusLabel/StatusLabel.vue'
import { BACKUP_LIMIT } from '../../../../src/shared/backups'

import { DELETE_BACKUP_TITLE, RESTORE_BACKUP_TITLE, REVEAL_BACKUP_TITLE } from '../shared/no-ops'
import { useSettingsPrototypeStore } from './store'

/**
 * The list keeps its place when a restore fails: the notice names the step, and
 * the backup it left untouched stays directly below it. Restorable is not a
 * mood word — a row says whether its manifest can be read (`F-10`).
 */
const store = useSettingsPrototypeStore()

const backupCount = computed(() => store.facts.backupRows.length)

const backupCountLabel = computed(() => `${backupCount.value} ${backupCount.value === 1 ? 'backup' : 'backups'}`)

const prunedCopy = computed(() => {
  const count = store.facts.backupsPruned ?? 0
  const subject = count === 1 ? 'older backup was' : 'older backups were'
  return `${count} ${subject} pruned this session. Up to ${BACKUP_LIMIT} prunable backups are kept; safety exemptions can leave more.`
})
</script>
