<template>
  <Button v-bind="mergeProps(iconOnlyAttrs, $attrs)" :variant="variant" :size="size">
    <FolderOpen v-if="isIconOnly" :size="14" :stroke-width="1.5" class="size-3.5" aria-hidden="true" />
    <template v-else>
      <FolderOpen :stroke-width="1.5" aria-hidden="true" />
      {{ label }}
    </template>
  </Button>
</template>

<script setup lang="ts">
import { FolderOpen } from '@lucide/vue'
import { computed, mergeProps } from 'vue'

import Button from '../ui/Button/Button.vue'
import type { ButtonVariants } from '../ui/Button/variants'

/**
 * Every affordance that opens a path in Finder, so the glyph, its weight and
 * the two forms live once. The text form leaves the glyph's size to the
 * button's own `[&_svg]` rule ([icons.md](../../../../docs/design/icons.md)):
 * a `:size` here would be overridden and restate a value `Button` owns. The
 * icon-only form is the documented exception at 14px, so it sets both the
 * prop and the class that wins over that rule.
 *
 * Callers keep their `data-testid`, `class`, `disabled` and `click`: the
 * wrapper draws no attributes of its own, so `$attrs` reaches `Button`.
 */
interface Props {
  label?: string
  isIconOnly?: boolean
  accessibleName?: string
  variant?: ButtonVariants['variant']
  size?: ButtonVariants['size']
}

const props = withDefaults(defineProps<Props>(), {
  variant: 'secondary',
  size: 'sm',
})

/**
 * A lone glyph needs the name and tooltip its text form gets from the label.
 * Bound before `$attrs` so a caller's own attribute still wins, and omitted
 * entirely for the text form, where binding `undefined` would wipe a caller's
 * `title`.
 */
const iconOnlyAttrs = computed(() =>
  props.isIconOnly ? { 'aria-label': props.accessibleName, title: props.accessibleName } : {},
)

defineOptions({ inheritAttrs: false })
</script>
