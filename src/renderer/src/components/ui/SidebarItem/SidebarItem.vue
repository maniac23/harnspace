<template>
  <RouterLink
    :to="to"
    class="ds-interactive flex items-center rounded-row text-ink-muted hover:bg-accent-tint/60 hover:text-ink aria-[current=page]:bg-accent-tint aria-[current=page]:font-medium aria-[current=page]:text-ink"
    :class="isCollapsed ? 'h-10 justify-center' : 'h-row-sidebar gap-2.5 px-2.5'"
  >
    <span class="grid size-4 shrink-0 place-items-center">
      <slot name="icon" />
    </span>
    <span :class="isCollapsed ? 'sr-only' : 'truncate'"><slot /></span>
  </RouterLink>
</template>

<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { RouterLink, type RouteLocationRaw } from 'vue-router'

import { useSidebarStore } from '../../../stores/sidebar'

/**
 * A sidebar row is a route, not an `<a href>`: `RouterLink` keeps history in
 * the router and supplies `aria-current="page"` for the current route. In the
 * rail the label stays in the accessibility tree; only its paint is removed.
 */
interface Props {
  to: RouteLocationRaw
}

defineProps<Props>()

const { isCollapsed } = storeToRefs(useSidebarStore())
</script>
