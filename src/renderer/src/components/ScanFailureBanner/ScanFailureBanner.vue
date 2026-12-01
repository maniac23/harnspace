<template>
  <div
    role="alert"
    class="ds-no-drag flex shrink-0 items-center gap-1.5 border-b border-border bg-surface px-8 py-1.5 text-small text-ink-muted"
  >
    <TriangleAlert class="shrink-0 text-status-broken" :size="14" :stroke-width="1.5" aria-hidden="true" />
    <span class="min-w-0 flex-1">
      <strong class="font-medium text-ink">The last scan did not finish.</strong>
      {{ detail }}
    </span>
    <Button variant="secondary" size="sm" @click="emit('rescan')">{{ rescanLabel }}</Button>
  </div>
</template>

<script setup lang="ts">
import { TriangleAlert } from '@lucide/vue'

import Button from '../ui/Button/Button.vue'

/**
 * The shell's pinned scan-failure banner (ADR 0014, product audit F-07): flush
 * with the window edge, above the page header, and opted out of dragging so
 * `Rescan` stays clickable. It is a shell surface, not a `Notice` — the banner
 * carries the whole-scan state and spans the content column.
 *
 * The shell mounts it while `AppState.lastScanOutcome` is a failure, passes the
 * copy and handles `rescan`; the next successful import removes it.
 */
interface Props {
  detail?: string
  rescanLabel?: string
}

withDefaults(defineProps<Props>(), {
  detail: 'Counts below are from the scan before it.',
  rescanLabel: 'Rescan',
})

const emit = defineEmits<{ rescan: [] }>()
</script>
