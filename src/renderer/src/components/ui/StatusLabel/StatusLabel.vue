<template>
  <span class="text-base" :class="toneClass">
    <CircleAlert
      v-if="props.icon === 'info'"
      class="mr-1.5 inline-block align-text-bottom"
      :size="14"
      :stroke-width="1.5"
      aria-hidden="true"
    />
    <TriangleAlert
      v-else-if="props.icon === 'warning'"
      class="mr-1.5 inline-block align-text-bottom"
      :size="14"
      :stroke-width="1.5"
      aria-hidden="true"
    />
    <Check
      v-else-if="props.icon === 'check'"
      class="mr-1.5 inline-block align-text-bottom"
      :size="14"
      :stroke-width="1.5"
      aria-hidden="true"
    />
    <slot />
  </span>
</template>

<script setup lang="ts">
import { Check, CircleAlert, TriangleAlert } from '@lucide/vue'
import { computed } from 'vue'

/**
 * The one carrier of a status: a tone, an optional shape, and the label in the
 * slot. Managed and Detected stay neutral; Drifted and Broken add the warning
 * triangle, so status is never colour alone (`docs/design/DESIGN.md`).
 *
 * Inline, not `inline-flex`: a flex container takes its baseline from its first
 * item, and a 14px glyph's baseline is its bottom edge — two pixels below the
 * label's — so a status in a baseline-aligned row read as sitting off the name
 * it belongs to. The glyph is inline-block on the text's baseline instead.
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
