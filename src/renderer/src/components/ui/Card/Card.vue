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

const cardBody = { padded: 'padded', flush: 'flush', list: 'list' } as const

export type CardBody = (typeof cardBody)[keyof typeof cardBody]

interface Props {
  title?: string
  body?: CardBody
}

const props = defineProps<Props>()
const slots = useSlots()

/**
 * `padded` (the default) keeps titled/untitled body spacing, `flush` removes
 * body padding, and `list` keeps a divided list inset without restating side
 * padding, with unchanged row vertical spacing.
 */
const bodyClass = computed(() => {
  if (props.body === cardBody.flush) return undefined
  if (props.body === cardBody.list) return 'px-5'
  return props.title === undefined && slots.header === undefined ? 'p-5' : 'px-5 pb-5'
})
</script>
