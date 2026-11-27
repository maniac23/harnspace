<template>
  <div v-if="conflicts.length > 0" class="flex flex-col gap-3" :data-testid="testId">
    <p
      v-for="copy in copies"
      :key="copy"
      class="flex gap-1.5 border border-border border-l-2 border-l-status-broken bg-surface p-2 px-3"
    >
      <TriangleAlert :size="14" :stroke-width="1.5" class="mt-px shrink-0 text-status-broken" aria-hidden="true" />
      <span class="text-small text-ink-muted">{{ copy }}</span>
    </p>
  </div>
</template>

<script setup lang="ts">
import { TriangleAlert } from '@lucide/vue'
import { computed } from 'vue'

import type { WriteConflict } from '../../../../shared/write'
import { CONFLICT_COPY } from '../../derive/write-copy'

/** A blocked plan's reasons, in one place: install and remove both show them. */
interface Props {
  conflicts: readonly WriteConflict[]
  testId: string
}

const props = defineProps<Props>()

const copies = computed(() => props.conflicts.map((conflict) => CONFLICT_COPY[conflict.code]))
</script>
