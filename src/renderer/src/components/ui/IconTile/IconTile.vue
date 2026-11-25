<template>
  <div class="grid shrink-0 place-items-center" :class="[sizeClass, toneClass]">
    <slot />
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'

interface Props {
  size?: 'sm' | 'md' | 'lg'
  tone?: 'accent' | 'neutral' | 'raised'
}

const props = withDefaults(defineProps<Props>(), { size: 'md', tone: 'accent' })

const sizeClass = computed(
  () =>
    ({
      sm: 'size-7 rounded-row',
      md: 'size-8 rounded-row',
      lg: 'size-16 rounded-card',
    })[props.size],
)

const toneClass = computed(
  () =>
    ({
      accent: 'bg-accent-tint text-accent-strong',
      neutral: 'bg-canvas text-ink-muted',
      raised: 'border border-border bg-surface-raised text-ink',
    })[props.tone],
)
</script>
