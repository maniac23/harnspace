<template>
  <span :class="pillVariants({ variant: props.variant, size: props.size })">
    <span
      v-if="props.dot"
      class="size-1.5 shrink-0 rounded-full"
      :class="props.variant === 'ok' ? 'bg-status-ok-dot' : 'bg-ink-subtle'"
      aria-hidden="true"
    />
    <slot />
  </span>
</template>

<script setup lang="ts">
import type { PillVariants } from './variants'
import { pillVariants } from './variants'

interface Props {
  variant?: PillVariants['variant']
  size?: PillVariants['size']
  dot?: boolean
}

const props = withDefaults(defineProps<Props>(), { variant: 'neutral', size: 'sm', dot: false })
</script>
