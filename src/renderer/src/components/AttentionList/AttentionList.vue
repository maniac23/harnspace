<template>
  <div v-if="surface.kind === 'no-scan'" class="text-body text-ink-muted" data-testid="attention-no-scan">
    Attention arrives with the first scan.
  </div>

  <div
    v-else-if="surface.kind === 'clear'"
    class="flex flex-col gap-2 rounded-card border border-border bg-surface-raised p-5"
    data-testid="attention-empty"
  >
    <p class="text-base-medium text-ink">Nothing needs attention</p>
    <p class="text-small text-ink-muted">
      Broken and Drifted installations appear here. Every installation currently reads Managed or Detected.
    </p>
  </div>

  <RowHighlight
    v-else
    class="overflow-hidden rounded-card border border-border bg-surface"
    surface-class="rounded-none"
  >
    <ul class="flex flex-col" data-testid="attention-list">
      <li
        v-for="row in recoveryRows"
        :key="row.key"
        class="border-t border-border first:border-t-0"
        data-highlight-row
        data-testid="attention-recovery-row"
      >
        <div class="flex flex-col gap-2 px-5 py-4">
          <span class="flex flex-wrap items-baseline gap-4">
            <StatusLabel tone="broken" icon="warning">Unresolved</StatusLabel>
            <span class="truncate text-base-medium text-ink" data-testid="attention-name">
              {{ row.operationLabel }} interrupted
            </span>
            <span class="text-small text-ink-subtle">Write recovery</span>
            <RevealButton
              v-if="row.backupId !== undefined"
              label="Reveal backup"
              class="ml-auto self-center"
              data-testid="attention-recovery-reveal"
              @click="revealBackup(row.backupId)"
            />
          </span>
          <span class="text-small text-ink-muted" data-testid="attention-recovery-message">
            The rollback could not finish. The backup was kept; restore it from Backups.
          </span>
          <span
            v-if="row.backupId !== undefined"
            class="truncate font-mono text-mono text-ink-subtle"
            data-testid="attention-backup"
          >
            {{ row.backupId }}
          </span>
        </div>
      </li>

      <li v-for="row in surface.rows" :key="row.key" class="border-t border-border first:border-t-0" data-highlight-row>
        <RouterLink :to="row.href" class="flex flex-col gap-2 px-5 py-4" data-testid="attention-link">
          <span class="flex items-baseline gap-4">
            <SkillStatus :status="row.status" />
            <span class="truncate text-base-medium text-ink" data-testid="attention-name">{{ row.name }}</span>
            <span class="text-small text-ink-subtle">{{ row.agentName }} · {{ row.kindLabel }}</span>
            <span class="ml-auto shrink-0 self-center text-ink-subtle" aria-hidden="true">
              <ChevronRight :size="14" :stroke-width="1.5" />
            </span>
          </span>
          <span
            v-if="row.problemMessage !== undefined"
            class="text-small text-ink-muted"
            data-testid="attention-problem"
          >
            {{ row.problemMessage }}
          </span>
          <span class="truncate font-mono text-mono text-ink-subtle" data-testid="attention-path">{{ row.path }}</span>
        </RouterLink>
      </li>
    </ul>
  </RowHighlight>
</template>

<script setup lang="ts">
import { ChevronRight } from '@lucide/vue'
import { computed } from 'vue'
import { RouterLink } from 'vue-router'

import { revealInFinder } from '../../bridge/client'
import type { AttentionSurface } from '../../derive/attention'
import RevealButton from '../RevealButton/RevealButton.vue'
import RowHighlight from '../ui/RowHighlight/RowHighlight.vue'
import StatusLabel from '../ui/StatusLabel/StatusLabel.vue'
import SkillStatus from '../SkillStatus/SkillStatus.vue'

// Only Broken, Drifted and a failed rollback reach this list; the derivation
// owns that rule, so this component never decides what counts as attention. A
// condition row is the link, because it is only useful if it lands on the
// Installation that caused it (`docs/product/skills-ux.md`, "Writing down what
// the Dashboard may link to"). An unresolved recovery has no Installation to
// land on, so it names the backup and reveals it instead.
interface Props {
  surface: AttentionSurface
}

const props = defineProps<Props>()

const recoveryRows = computed(() => (props.surface.kind === 'conditions' ? (props.surface.recoveryRows ?? []) : []))

const revealBackup = (backupId: string | undefined): void => {
  if (backupId === undefined) return
  void revealInFinder({ kind: 'backup', backupId })
}
</script>
