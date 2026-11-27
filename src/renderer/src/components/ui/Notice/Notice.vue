<template>
  <div
    :role="tone === 'broken' ? 'alert' : 'status'"
    class="flex items-center gap-3 rounded-card border border-border px-4 py-2.5"
    :class="tone === 'broken' ? 'bg-status-broken-tint' : 'bg-surface'"
  >
    <CircleAlert
      v-if="tone === 'warning'"
      class="shrink-0 text-status-drifted"
      :size="16"
      :stroke-width="1.5"
      aria-hidden="true"
    />
    <TriangleAlert
      v-else-if="tone === 'broken'"
      class="shrink-0 text-status-broken"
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
import { CircleAlert, Info, TriangleAlert } from '@lucide/vue'

/**
 * A persistent inline banner. `warning` is the attention tone the drifted pair
 * carries; `broken` is the stronger severity and adds the broken tint plus a
 * triangle, so a colour is never the only difference. `neutral` is
 * information, not a quieter warning.
 */
interface Props {
  tone?: 'warning' | 'broken' | 'neutral'
}

withDefaults(defineProps<Props>(), { tone: 'warning' })
</script>
