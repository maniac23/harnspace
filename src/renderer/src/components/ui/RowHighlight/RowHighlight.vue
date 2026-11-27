<template>
  <div class="relative isolate" @pointerenter="onPointerMove" @pointermove="onPointerMove" @pointerleave="clear">
    <div
      ref="surface"
      class="pointer-events-none absolute inset-x-0 top-0 -z-10 bg-accent-tint/60 ds-row-highlight"
      :class="[surfaceClass, isLit ? 'opacity-100' : 'opacity-0']"
      aria-hidden="true"
    />
    <slot />
  </div>
</template>

<script setup lang="ts">
import { watch } from 'vue'

import { useRowHighlight } from '../../../composables/useRowHighlight'

/**
 * The container half of the shared row highlight: one surface glides behind
 * whichever `[data-highlight-row]` the pointer is over, on the in-house 500/40
 * spring. Menus, contiguous lists and the sidebar use the same composable, so
 * there is one spring and one 200ms fade to tune.
 *
 * `surfaceClass` carries the radius the rows use; a table or a full-bleed list
 * passes `rounded-none`. `isSuspended` fades the surface while the container's
 * rows are moving (the sidebar's collapse), because a row height read at the
 * wrong moment would leave a stale band.
 */
interface Props {
  surfaceClass?: string
  isSuspended?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  surfaceClass: 'rounded-row',
  isSuspended: false,
})

const { isLit, surface, handlePointerMove, clear } = useRowHighlight()

/** A suspended container has rows in flight, so it has no stable target. */
const onPointerMove = (event: PointerEvent): void => {
  if (props.isSuspended) return
  handlePointerMove(event)
}

watch(
  () => props.isSuspended,
  (isSuspended) => {
    if (isSuspended) clear()
  },
)
</script>
