<template>
  <span
    class="inline-flex items-center gap-(--ah-space-2) text-caption whitespace-nowrap"
    :class="TONE[status]"
    :data-status="status"
    data-testid="skill-status"
  >
    <TriangleAlert v-if="status === 'broken'" class="size-(--ah-type-caption-size)" aria-hidden="true" />
    <CircleAlert v-else-if="status === 'drifted'" class="size-(--ah-type-caption-size)" aria-hidden="true" />
    {{ STATUS_LABELS[status] }}
  </span>
</template>

<script setup lang="ts">
import { CircleAlert, TriangleAlert } from '@lucide/vue'

import type { InstallationStatus } from '../../../../shared/scan'
import { STATUS_LABELS } from '../../derive/skills'

// Managed and Detected carry no glyph: the ordinary states must not look like
// attention. Drifted and Broken carry the shape as well as the label, so status
// is never colour alone (`docs/design/visual-language.md`).
interface Props {
  status: InstallationStatus
}

defineProps<Props>()

const TONE: Readonly<Record<InstallationStatus, string>> = {
  detected: 'text-text-subtle',
  managed: 'text-text-muted',
  drifted: 'text-status-drifted',
  broken: 'text-status-broken',
}
</script>
