<template>
  <section class="rounded-card border border-border bg-surface">
    <header
      v-if="title || $slots.header || $slots.action"
      class="flex items-baseline justify-between gap-4 px-5 pb-3 pt-5"
    >
      <h2 class="text-title-3 text-ink">
        <slot name="header">{{ title }}</slot>
      </h2>
      <slot name="action" />
    </header>
    <div :class="bodyClass">
      <slot />
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, useSlots } from 'vue'

interface Props {
  title?: string
  padded?: boolean
}

const props = withDefaults(defineProps<Props>(), { padded: true })
const slots = useSlots()

/**
 * A divided list owns its side padding so the first and last rows sit one row
 * padding from the card edge; every other body keeps the card's own padding.
 * `padded=false` hands the body's padding entirely to the caller, so it is for
 * a list body, not for a card that keeps its title row.
 */
const bodyClass = computed(() => {
  if (!props.padded) return undefined
  return props.title === undefined && slots.header === undefined ? 'p-5' : 'px-5 pb-5'
})
</script>
