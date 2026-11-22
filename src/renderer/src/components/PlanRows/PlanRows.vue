<template>
  <dl class="flex flex-col gap-(--ah-space-3) text-base">
    <div v-for="row in rows" :key="row.label" class="flex gap-(--ah-space-5)">
      <dt class="w-(--ah-size-key-column-width) shrink-0 text-small text-text-subtle">{{ row.label }}</dt>
      <dd
        class="min-w-0 flex-1 text-text"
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
