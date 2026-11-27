<template>
  <div v-if="surface.kind === 'no-scan'" class="text-body text-text-muted" data-testid="attention-no-scan">
    Attention arrives with the first scan.
  </div>

  <div
    v-else-if="surface.kind === 'clear'"
    class="flex flex-col gap-(--ah-space-2) border border-border bg-surface-raised p-(--ah-space-5)"
    data-testid="attention-empty"
  >
    <p class="text-base-medium text-text">Nothing needs attention</p>
    <p class="text-small text-text-muted">
      Broken and Drifted installations appear here. Every installation currently reads Managed or Detected.
    </p>
  </div>

  <RowHighlight v-else class="overflow-hidden border border-border bg-surface" surface-class="rounded-none">
    <ul class="flex flex-col" data-testid="attention-list">
      <li v-for="row in surface.rows" :key="row.key" class="border-t border-border first:border-t-0" data-highlight-row>
        <RouterLink
          :to="row.href"
          class="flex flex-col gap-(--ah-space-2) px-(--ah-space-5) py-(--ah-space-4)"
          data-testid="attention-link"
        >
          <span class="flex items-baseline gap-(--ah-space-4)">
            <SkillStatus :status="row.status" />
            <span class="truncate text-base-medium text-text" data-testid="attention-name">{{ row.name }}</span>
            <span class="text-small text-text-subtle">{{ row.agentName }} · {{ row.kindLabel }}</span>
            <span class="ml-auto shrink-0 self-center text-text-subtle" aria-hidden="true">
              <ChevronRight :size="14" :stroke-width="1.5" />
            </span>
          </span>
          <span
            v-if="row.problemMessage !== undefined"
            class="text-small text-text-muted"
            data-testid="attention-problem"
          >
            {{ row.problemMessage }}
          </span>
          <span class="truncate font-mono text-mono text-text-subtle" data-testid="attention-path">{{ row.path }}</span>
        </RouterLink>
      </li>
    </ul>
  </RowHighlight>
</template>

<script setup lang="ts">
import { ChevronRight } from '@lucide/vue'
import { RouterLink } from 'vue-router'

import type { AttentionSurface } from '../../derive/attention'
import RowHighlight from '../ui/RowHighlight/RowHighlight.vue'
import SkillStatus from '../SkillStatus/SkillStatus.vue'

// Only Broken and Drifted reach this list; the derivation owns that rule, so
// this component never decides what counts as attention. The row is the link,
// because a condition is only useful if it lands on the Installation that
// caused it (`docs/product/skills-ux.md`, "Writing down what the Dashboard may
// link to").
interface Props {
  surface: AttentionSurface
}

defineProps<Props>()
</script>
