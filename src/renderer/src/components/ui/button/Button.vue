<script setup lang="ts">
import { Primitive } from 'reka-ui'
import type { Component, HTMLAttributes } from 'vue'

import { cn } from '@/lib/utils'

import { buttonVariants, type ButtonVariants } from './variants'

// Declared flat rather than extending reka-ui's PrimitiveProps: the SFC
// compiler cannot resolve an imported base interface, and the two members it
// would contribute are these two.
const props = withDefaults(
  defineProps<{
    as?: string | Component
    asChild?: boolean
    variant?: ButtonVariants['variant']
    size?: ButtonVariants['size']
    class?: HTMLAttributes['class']
  }>(),
  { as: 'button' },
)
</script>

<template>
  <Primitive
    :as="as"
    :as-child="asChild"
    :class="cn(buttonVariants({ variant, size }), props.class)"
  >
    <slot />
  </Primitive>
</template>
