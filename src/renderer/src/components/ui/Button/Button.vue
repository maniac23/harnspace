<template>
  <Primitive
    data-slot="button"
    :data-variant="variant"
    :data-size="size"
    :as="as"
    :as-child="asChild"
    :class="cn(buttonVariants({ variant, size }), props.class)"
  >
    <slot />
  </Primitive>
</template>

<script setup lang="ts">
import { cn } from 'cn'
import { Primitive } from 'reka-ui'
import type { Component, HTMLAttributes } from 'vue'

import { buttonVariants, type ButtonVariants } from './variants'

// Flat rather than `interface Props extends PrimitiveProps`: the SFC compiler
// cannot resolve an imported base interface, and these are the only two members
// it would contribute.
interface Props {
  as?: string | Component
  asChild?: boolean
  variant?: ButtonVariants['variant']
  size?: ButtonVariants['size']
  class?: HTMLAttributes['class']
}

const props = withDefaults(defineProps<Props>(), { as: 'button' })
</script>
