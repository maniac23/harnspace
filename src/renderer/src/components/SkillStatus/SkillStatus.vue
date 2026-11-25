<template>
  <StatusLabel
    :tone="APPEARANCE[status].tone"
    :icon="APPEARANCE[status].icon"
    :data-status="status"
    data-testid="skill-status"
  >
    {{ STATUS_LABELS[status] }}
  </StatusLabel>
</template>

<script setup lang="ts">
import type { InstallationStatus } from '../../../../shared/scan'
import { STATUS_LABELS } from '../../derive/skills'
import StatusLabel from '../ui/StatusLabel/StatusLabel.vue'

/**
 * `StatusLabel` is the one carrier of a status. Managed and Detected stay
 * neutral; Drifted and Broken add the warning triangle, so status is never
 * colour alone (`docs/design/visual-language.md`). One record holds both facts
 * so the tone and the shape cannot drift apart.
 */
interface Props {
  status: InstallationStatus
}

defineProps<Props>()

const APPEARANCE = {
  detected: { tone: 'subtle', icon: 'none' },
  managed: { tone: 'neutral', icon: 'none' },
  drifted: { tone: 'drifted', icon: 'warning' },
  broken: { tone: 'broken', icon: 'warning' },
} as const satisfies Record<
  InstallationStatus,
  { tone: 'neutral' | 'subtle' | 'drifted' | 'broken'; icon: 'none' | 'info' | 'warning' | 'check' }
>
</script>
