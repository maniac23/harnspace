<template>
  <span
    class="inline-flex h-6 shrink-0 items-center gap-1.5 rounded-pill px-2.5 text-small font-medium"
    :class="appearance.tint"
  >
    <TriangleAlert v-if="appearance.shape === 'warning'" :size="13" :stroke-width="1.5" aria-hidden="true" />
    <span v-else class="size-1.5 shrink-0 rounded-full" :class="appearance.dot" aria-hidden="true" />
    {{ appearance.label }}
  </span>
</template>

<script setup lang="ts">
import { TriangleAlert } from '@lucide/vue'
import { computed } from 'vue'

import { STATUS_LABELS } from '@/derive/skills'
import type { InstallationStatus } from '../../../../src/shared/scan'

/**
 * The list's and the detail's status chip. The shipping `SkillStatus` is a
 * `StatusLabel` — neutral text, no fill — because the spec sheet banned pills
 * for a skill status; this prototype puts the same words and shapes on a tint
 * instead, which is the composition the current review is testing. Status is
 * still never colour alone: Drifted and Broken keep the triangle, and every
 * chip keeps its word.
 *
 * `healthy` is the detail header's summary of a skill with nothing to fix; it
 * is not an Installation status and never appears in a row.
 */
export type SkillStatusKey = InstallationStatus | 'healthy'

interface Appearance {
  readonly label: string
  readonly tint: string
  readonly shape: 'dot' | 'warning'
  readonly dot?: string
}

const APPEARANCE: Readonly<Record<SkillStatusKey, Appearance>> = {
  healthy: { label: 'Healthy', tint: 'bg-status-ok-tint text-status-ok', shape: 'dot', dot: 'bg-status-ok-dot' },
  detected: {
    label: STATUS_LABELS.detected,
    tint: 'bg-status-ok-tint text-status-ok',
    shape: 'dot',
    dot: 'bg-status-ok-dot',
  },
  managed: { label: STATUS_LABELS.managed, tint: 'bg-canvas text-ink-muted', shape: 'dot', dot: 'bg-ink-subtle' },
  drifted: { label: STATUS_LABELS.drifted, tint: 'bg-status-drifted-tint text-status-drifted', shape: 'warning' },
  broken: { label: STATUS_LABELS.broken, tint: 'bg-status-broken-tint text-status-broken', shape: 'warning' },
}

interface Props {
  status: SkillStatusKey
}

const props = defineProps<Props>()

const appearance = computed(() => APPEARANCE[props.status])
</script>
