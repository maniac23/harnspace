<template>
  <dl class="grid grid-cols-3 gap-4" aria-label="Scan counts" data-testid="setup-scan-counts">
    <div v-for="kind in RESOURCE_KINDS" :key="kind" class="flex flex-col gap-1">
      <dt class="text-overline uppercase tracking-overline text-ink-muted">{{ RESOURCE_KIND_PLURALS[kind] }}</dt>
      <dd class="font-mono text-title-2 tabular-nums text-ink" :data-testid="`setup-scan-count-${kind}`">
        {{ counts[kind] ?? '—' }}
      </dd>
    </div>
  </dl>
</template>

<script setup lang="ts">
import { RESOURCE_KINDS } from '../../../../shared/scan'
import { RESOURCE_KIND_PLURALS } from '../../derive/resource-kinds'
import type { SetupCounts } from '../../derive/setup'

/**
 * The three counts, one row, with a dash for unknown. Unknown is not zero, so
 * the dash is a value the eye can tell apart from the empty scan's 0.
 */
interface Props {
  counts: SetupCounts
}

defineProps<Props>()
</script>
