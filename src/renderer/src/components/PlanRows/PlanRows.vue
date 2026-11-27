<template>
  <dl class="flex flex-col gap-3 text-base">
    <div v-for="row in rows" :key="row.label" class="flex gap-5">
      <dt class="w-40 shrink-0 text-small text-ink-subtle">{{ row.label }}</dt>
      <dd
        class="min-w-0 flex-1 text-ink"
        :class="row.isMono ? 'font-mono text-mono break-words' : ''"
        :data-testid="row.testId"
      >
        {{ row.value }}
      </dd>
    </div>
  </dl>
</template>

<script setup lang="ts">
import type { PlanRow } from '../../derive/write-copy'

/** The install sheet's labelled facts; paths are mono, values are not. */
interface Props {
  rows: readonly PlanRow[]
}

defineProps<Props>()
</script>
