<template>
  <span class="inline-flex items-center gap-1.5 text-base" :class="toneClass">
    <CircleAlert v-if="props.icon === 'info'" :size="14" :stroke-width="1.5" aria-hidden="true" />
    <TriangleAlert v-else-if="props.icon === 'warning'" :size="14" :stroke-width="1.5" aria-hidden="true" />
    <Check v-else-if="props.icon === 'check'" :size="14" :stroke-width="1.5" aria-hidden="true" />
    <slot />
  </span>
</template>

<script setup lang="ts">
import { Check, CircleAlert, TriangleAlert } from '@lucide/vue'
import { computed } from 'vue'

/**
 * The one carrier of a status: a tone, an optional shape, and the label in the
 * slot. Managed and Detected stay neutral; Drifted and Broken add the warning
 * triangle, so status is never colour alone (`docs/design/visual-language.md`).
 */
interface Props {
  tone?: 'neutral' | 'subtle' | 'drifted' | 'broken'
  icon?: 'none' | 'info' | 'warning' | 'check'
}

const props = withDefaults(defineProps<Props>(), { tone: 'neutral', icon: 'none' })

const toneClass = computed(
  () =>
    ({
      neutral: 'text-ink-muted',
      subtle: 'text-ink-subtle',
      drifted: 'text-status-drifted',
      broken: 'text-status-broken',
    })[props.tone],
)
</script>
