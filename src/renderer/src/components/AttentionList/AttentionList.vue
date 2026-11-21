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

  <ul v-else class="flex flex-col" data-testid="attention-list">
    <li
      v-for="row in surface.rows"
      :key="row.key"
      class="flex flex-col gap-(--ah-space-4) border-t border-border py-(--ah-space-3) first:border-t-0 first:pt-0"
      data-testid="attention-row"
    >
      <div class="flex items-baseline gap-(--ah-space-4)">
        <SkillStatus :status="row.status" />
        <span class="truncate text-base-medium text-text" data-testid="attention-name">{{ row.name }}</span>
        <span class="text-small text-text-subtle">{{ row.agentName }} · {{ row.kindLabel }}</span>
      </div>
      <p v-if="row.problemMessage !== undefined" class="text-small text-text-muted" data-testid="attention-problem">
        {{ row.problemMessage }}
      </p>
      <p class="truncate font-mono text-mono text-text-subtle" data-testid="attention-path">{{ row.path }}</p>
    </li>
  </ul>
</template>

<script setup lang="ts">
import type { AttentionSurface } from '../../derive/attention'
import SkillStatus from '../SkillStatus/SkillStatus.vue'

// Only Broken and Drifted reach this list; the derivation owns that rule, so
// this component never decides what counts as attention.
interface Props {
  surface: AttentionSurface
}

defineProps<Props>()
</script>
