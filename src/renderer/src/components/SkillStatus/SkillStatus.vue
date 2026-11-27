<template>
  <span
    class="inline-flex h-6 shrink-0 items-center gap-1.5 rounded-pill px-2.5 text-small font-medium"
    :class="appearance.tint"
    :data-status="status"
    data-testid="skill-status"
  >
    <TriangleAlert v-if="appearance.shape === 'warning'" :size="13" :stroke-width="1.5" aria-hidden="true" />
    <span v-else class="size-1.5 shrink-0 rounded-full" :class="appearance.dot" aria-hidden="true" />
    {{ appearance.label }}
  </span>
</template>

<script setup lang="ts">
import { TriangleAlert } from '@lucide/vue'
import { computed } from 'vue'

import { SKILL_STATUS_LABELS, type SkillStatusKey } from '../../derive/skills'

/**
 * A skill's status as the tinted chip `docs/product/skills-ux.md` defines: the
 * same words and shapes on the list row, every Installation card and the detail
 * header. Managed and Detected keep a dot; Drifted and Broken add the warning
 * triangle, and every chip keeps its word, so status is never colour alone
 * (`docs/design/DESIGN.md`, Status).
 *
 * `healthy` is the detail header's summary of a skill with nothing to fix; it
 * is not an Installation status and never appears in a row.
 */
interface Props {
  status: SkillStatusKey
}

const props = defineProps<Props>()

interface Appearance {
  readonly label: string
  readonly tint: string
  readonly shape: 'dot' | 'warning'
  readonly dot?: string
}

const APPEARANCE: Readonly<Record<SkillStatusKey, Appearance>> = {
  healthy: {
    label: SKILL_STATUS_LABELS.healthy,
    tint: 'bg-status-ok-tint text-status-ok',
    shape: 'dot',
    dot: 'bg-status-ok-dot',
  },
  detected: {
    label: SKILL_STATUS_LABELS.detected,
    tint: 'bg-status-ok-tint text-status-ok',
    shape: 'dot',
    dot: 'bg-status-ok-dot',
  },
  managed: { label: SKILL_STATUS_LABELS.managed, tint: 'bg-canvas text-ink-muted', shape: 'dot', dot: 'bg-ink-subtle' },
  drifted: { label: SKILL_STATUS_LABELS.drifted, tint: 'bg-status-drifted-tint text-status-drifted', shape: 'warning' },
  broken: { label: SKILL_STATUS_LABELS.broken, tint: 'bg-status-broken-tint text-status-broken', shape: 'warning' },
}

const appearance = computed(() => APPEARANCE[props.status])
</script>
