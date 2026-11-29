<template>
  <Primitive
    data-slot="button"
    :data-variant="variant"
    :data-size="size"
    :as="as"
    :as-child="asChild"
    :type="isNativeButton ? type : undefined"
    :class="cn(buttonVariants({ variant, size }), props.class)"
  >
    <slot />
  </Primitive>
</template>

<script setup lang="ts">
import { Primitive } from 'reka-ui'
import { computed, type Component, type HTMLAttributes } from 'vue'

import { cn } from '../../../lib/cn'
import { buttonVariants, type ButtonVariants } from './variants'

// Flat rather than `interface Props extends PrimitiveProps`: the SFC compiler
// cannot resolve an imported base interface, and these are the only two members
// it would contribute.
interface Props {
  as?: string | Component
  asChild?: boolean
  variant?: ButtonVariants['variant']
  size?: ButtonVariants['size']
  type?: 'button' | 'submit' | 'reset'
  class?: HTMLAttributes['class']
}

const props = withDefaults(defineProps<Props>(), {
  as: 'button',
  variant: 'default',
  size: 'md',
  type: 'button',
})

/**
 * `type="button"` is the default so a Button inside a form never submits.
 * An `as-child` button renders its child (usually a link), which must not
 * receive a `type` attribute at all. Variant classes merge with the call
 * site's through this repo's `cn`, which knows the token names: a call site
 * that asks for a box no size step provides wins, and a caller's colour
 * replaces the variant's without the type step being read as a colour.
 */
const isNativeButton = computed(() => !props.asChild && props.as === 'button')
</script>
