<template>
  <div role="status" class="flex items-center gap-3 rounded-card border border-border bg-surface px-4 py-2.5">
    <CircleAlert
      v-if="tone === 'warning'"
      class="shrink-0 text-status-drifted"
      :size="16"
      :stroke-width="1.5"
      aria-hidden="true"
    />
    <Info v-else class="shrink-0 text-ink-subtle" :size="16" :stroke-width="1.5" aria-hidden="true" />
    <p class="min-w-0 flex-1 text-base text-ink"><slot /></p>
    <slot name="action" />
  </div>
</template>

<script setup lang="ts">
import { CircleAlert, Info } from '@lucide/vue'

interface Props {
  tone?: 'warning' | 'neutral'
}

withDefaults(defineProps<Props>(), { tone: 'warning' })
</script>
